// The Open Food Facts adapter (D3, L10): looks a barcode up and answers with a suggestion, never a write. It follows the API's terms
// (checked 2026-12-22, docs/prd.md data sources): at most 15 product reads a minute per IP address, so requests go one at a time at
// least 4 seconds apart; 429 and 503 are retried with back-off; a User-Agent of the form `AppName/Version`, with no contact (decided
// by the user, docs/decisions/product.md); and one request per barcode, whatever the answer was (found and not found are remembered).
// Free of Bun- and Node-only APIs: `fetch`, the clock and the wait are passed in.
import type { BarcodeLookup, BarcodeLookupPort, LookupUnavailableReason } from "@gramstock/shared/barcode-lookup";
import { FIELDS, FoundAnswer, NotFoundAnswer, suggestionOf } from "./response.ts";

/** The part of `fetch` this adapter uses, so it runs wherever a `fetch` exists and tests pass a fake. */
export type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<{
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export interface OpenFoodFactsOptions {
  /** `https://world.openfoodfacts.org`, or the staging server `https://world.openfoodfacts.net` while developing. */
  readonly baseUrl: string;
  /** The app's version, for the User-Agent `Gramstock/<version>`. */
  readonly version: string;
  readonly fetch: Fetch;
  /** Milliseconds between the starts of two requests. 4000 keeps under 15 a minute. */
  readonly minGapMs?: number;
  /** How many times a 429 or 503 is tried again. */
  readonly retries?: number;
  /** How many lookups may wait in the queue; one more is answered `busy` at once and sends nothing. */
  readonly maxWaiting?: number;
  /** The wait, in milliseconds: passed in because `setTimeout` is not part of the language, and tests move the clock by hand instead. */
  readonly sleep: (milliseconds: number) => Promise<void>;
  /** The clock, in milliseconds. Defaults to the system's. */
  readonly now?: () => number;
}

/** How many answers are remembered: a household scans a few hundred barcodes, so this is never the limit in practice. */
const REMEMBERED = 2000;
/** Barcodes are digits (EAN-8 to GTIN-14, UPC-A 12). Anything else is not sent: Open Food Facts has no product for it. */
const BARCODE = /^\d{6,14}$/u;

export function createOpenFoodFacts(options: OpenFoodFactsOptions): BarcodeLookupPort {
  const minGap = options.minGapMs ?? 4000;
  const retries = options.retries ?? 3;
  const maxWaiting = options.maxWaiting ?? 5;
  let waiting = 0;
  const now = options.now ?? Date.now;
  const { sleep } = options;
  const headers = { "user-agent": `Gramstock/${options.version}`, accept: "application/json" };
  const remembered = new Map<string, BarcodeLookup>();
  /** The queue: each request waits for the one before it, then for the gap. */
  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = Number.NEGATIVE_INFINITY;

  async function request(url: string): Promise<{ status: number; body: unknown } | { failed: LookupUnavailableReason }> {
    for (let attempt = 0; ; attempt += 1) {
      const wait = lastStart + minGap - now();
      if (wait > 0) {
        await sleep(wait);
      }
      lastStart = now();
      let answer: Awaited<ReturnType<Fetch>>;
      try {
        answer = await options.fetch(url, { headers });
      } catch {
        return { failed: "network" };
      }
      if (answer.status === 429 || answer.status === 503) {
        if (attempt >= retries) {
          return { failed: "busy" };
        }
        // The server's own advice when it gives one in seconds, otherwise 2, 4, 8 seconds.
        const advised = Number(answer.headers.get("retry-after"));
        await sleep(Number.isFinite(advised) && advised > 0 ? advised * 1000 : 2000 * 2 ** attempt);
        continue;
      }
      try {
        return { status: answer.status, body: await answer.json() };
      } catch {
        return { failed: "invalid_response" };
      }
    }
  }

  async function lookUp(barcode: string, language: string): Promise<BarcodeLookup> {
    const fields = [...FIELDS, `product_name_${language}`].join(",");
    const url = `${options.baseUrl}/api/v3.6/product/${encodeURIComponent(barcode)}?fields=${encodeURIComponent(fields)}`;
    const result = await request(url);
    if ("failed" in result) {
      return { status: "unavailable", reason: result.failed };
    }
    const found = FoundAnswer.safeParse(result.body);
    if (result.status === 200 && found.success) {
      return { status: "found", product: suggestionOf(barcode, found.data, language) };
    }
    if (result.status === 404 && NotFoundAnswer.safeParse(result.body).success) {
      return { status: "not_found" };
    }
    // Anything else is a server problem or an answer this adapter doesn't know: said so, never taken for "not found".
    return { status: "unavailable", reason: result.status >= 500 || result.status === 429 ? "source_error" : "invalid_response" };
  }

  return {
    lookupBarcode(barcode, language) {
      if (!BARCODE.test(barcode)) {
        return Promise.resolve({ status: "not_found" });
      }
      // The name depends on the language, so the language is part of what is remembered.
      const key = `${language}:${barcode}`;
      const known = remembered.get(key);
      if (known !== undefined) {
        return Promise.resolve(known);
      }
      if (waiting >= maxWaiting) {
        return Promise.resolve({ status: "unavailable", reason: "busy" });
      }
      waiting += 1;
      const next = tail.then(async () => {
        // A request that was waiting behind another for the same barcode finds its answer remembered by then.
        const earlier = remembered.get(key);
        if (earlier !== undefined) {
          return earlier;
        }
        const answer = await lookUp(barcode, language);
        // Only an answer is remembered; "unavailable" is tried again next time.
        if (answer.status !== "unavailable") {
          if (remembered.size >= REMEMBERED) {
            remembered.delete(remembered.keys().next().value ?? key);
          }
          remembered.set(key, answer);
        }
        return answer;
      }).finally(() => { waiting -= 1; });
      tail = next.catch(() => undefined);
      return next;
    },
  };
}
