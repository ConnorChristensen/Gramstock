// The phone scanner (D17). A scanner app posts each barcode here, and the host acts on it once, in the mode a scan screen chose
// last, however many screens are open. It stands where the scan screen stands for the camera: it calls the modules' operations.
// A scan-in is added at once unless something has to be typed (D1); then it waits until a scan screen adds or skips it. All of this is in memory: a restart forgets the
// mode, the waiting scans and the results, and stock itself is unaffected.
import { Hono } from "hono";
import type { Context } from "hono";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { CatalogModule } from "@gramstock/catalog/catalog";
import { StockFailure } from "@gramstock/stock-contract/errors";
import { needsTyping } from "@gramstock/stock-contract/needs-typing";
import { packageToOpen } from "@gramstock/stock-contract/package-to-open";
import type { StockModule } from "@gramstock/stock/stock";
import { MovementId, newId, PackageId, UnknownScanId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { ScannerKey } from "./scanner-key.ts";
import { PhoneScan, SetScanMode } from "@gramstock/shared/scanner";
import type { ScanMode, ScannerState, ScanOutcome, ScanResult, WaitingScan } from "@gramstock/shared/scanner";

/** Enough for a screen that looks once a second to miss none. */
const RESULTS_KEPT = 50;

interface Household {
  mode: ScanMode;
  waiting: WaitingScan[];
  results: ScanResult[];
  /** The scan being handled, so the next one waits: two scans of a product must not pick the same package. */
  last: Promise<unknown>;
}

export function createScanner(deps: { readonly catalog: CatalogModule; readonly stock: StockModule }) {
  const { catalog, stock } = deps;
  // An instance holds one household.
  const household: Household = { mode: "in", waiting: [], results: [], last: Promise.resolve() };

  async function act(context: RequestContext, barcode: string, mode: ScanMode): Promise<ScanOutcome> {
    const match = await catalog.findByBarcode(context, { barcode });
    if (match === null) {
      if (mode === "in") {
        await stock.recordUnknownScan(context, { id: newId(UnknownScanId), barcode });
      }
      return { kind: "unknown" };
    }
    if (match.product.kind !== "product") {
      return { kind: "not_a_product" };
    }
    const { id: product_id, name, measure } = match.product.food;
    const product = { name, measure, brand: match.product.product.brand, size: match.product.product.package_size };
    if (mode === "in") {
      const packageId = newId(PackageId);
      try {
        await stock.scanIn(context, { barcode, id: packageId });
      } catch (error) {
        if (!(error instanceof StockFailure && needsTyping(error.error.code))) {
          throw error;
        }
        household.waiting.push({ id: newId(MovementId), barcode, package_id: packageId });
        return { kind: "waiting", product };
      }
      return { kind: "added", product };
    }
    if (mode === "open") {
      const target = packageToOpen(await stock.listPackages(context, { product_id }));
      if (target === null) {
        return { kind: "nothing_to_open", product };
      }
      await stock.openPackage(context, { movement_id: newId(MovementId), package_id: target.id });
      return { kind: "opened", product };
    }
    const binned = mode === "bin";
    const removed = await stock.scanOut(context, { movement_id: newId(MovementId), product_id, removed_as: binned ? "binned" : "used_up" });
    return { kind: "taken_out", product, remaining: removed.remaining, binned };
  }

  return {
    state: (): ScannerState => ({ mode: household.mode, waiting: household.waiting, results: household.results }),
    setMode(mode: ScanMode): void {
      household.mode = mode;
    },
    /** Handles one barcode, after those before it, in the mode chosen when it arrived. */
    scan(context: RequestContext, barcode: string): Promise<ScanResult> {
      const mode = household.mode;
      const handled = household.last.then(async () => {
        let outcome: ScanOutcome;
        try {
          outcome = await act(context, barcode, mode);
        } catch (error) {
          if (error instanceof StockFailure || error instanceof CatalogFailure) {
            outcome = { kind: "refused", error: error.error };
          } else {
            console.error(error);
            outcome = { kind: "failed" };
          }
        }
        const result: ScanResult = { id: newId(MovementId), barcode, mode, outcome };
        household.results = [...household.results, result].slice(-RESULTS_KEPT);
        return result;
      });
      household.last = handled;
      return handled;
    },
    /** A waiting scan-in was added or skipped on a screen. Repeating it changes nothing. */
    dismiss(id: string): void {
      household.waiting = household.waiting.filter((scan) => scan.id !== id);
    },
  };
}

export type Scanner = ReturnType<typeof createScanner>;

export interface ScannerAccess {
  /** Who is signed in; throws without a session. */
  readonly contextOf: (request: Request) => Promise<RequestContext>;
  /** The same, or for a scan sent with the household's key, what that key may do. */
  readonly scanContextOf: (request: Request) => Promise<RequestContext>;
  readonly key: ScannerKey;
}

export function scannerRoutes(scanner: Scanner, access: ScannerAccess): Hono {
  const { contextOf, scanContextOf, key } = access;
  const app = new Hono();

  /** The JSON body, or null. Only `application/json` is read: a page of another website can't send that without the host's leave. */
  async function jsonOf(c: Context): Promise<unknown> {
    if (c.req.header("content-type")?.startsWith("application/json") !== true) {
      return null;
    }
    try {
      return await c.req.json();
    } catch {
      return null;
    }
  }
  const invalid = (c: Context) => c.json({ code: "BAD_REQUEST" }, 400);

  app.get("/", async (c) => {
    await contextOf(c.req.raw);
    return c.json(scanner.state());
  });
  app.put("/mode", async (c) => {
    await contextOf(c.req.raw);
    const body = SetScanMode.safeParse(await jsonOf(c));
    if (!body.success) {
      return invalid(c);
    }
    scanner.setMode(body.data.mode);
    return c.json(scanner.state());
  });
  app.post("/scans", async (c) => {
    const request = await scanContextOf(c.req.raw);
    const body = PhoneScan.safeParse(await jsonOf(c));
    if (!body.success) {
      return invalid(c);
    }
    return c.json(await scanner.scan(request, body.data.content));
  });
  app.get("/address", async (c) => {
    const { role } = await contextOf(c.req.raw);
    return c.json({ can_change: role === "owner", created_at: key.createdAt() });
  });
  app.post("/address", async (c) => {
    const { role } = await contextOf(c.req.raw);
    if (role !== "owner") {
      return c.json({ defined: true, code: "FORBIDDEN", status: 403, message: "FORBIDDEN", data: { code: "owner_only" } }, 403);
    }
    return c.json({ key: await key.replace() });
  });
  app.delete("/waiting/:id", async (c) => {
    await contextOf(c.req.raw);
    scanner.dismiss(c.req.param("id"));
    return c.json(scanner.state());
  });
  return app;
}
