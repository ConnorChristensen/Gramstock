// The adapter against made-up answers in the shapes Open Food Facts really gives (read 2026-12-22). No network: `fetch`, the clock and the wait are fakes.
import { expect, test } from "bun:test";
import { createOpenFoodFacts, type Fetch } from "../src/open-food-facts.ts";

interface Reply { readonly status: number; readonly body?: unknown; readonly retryAfter?: string; readonly throws?: boolean; readonly notJson?: boolean }

function found(product: Record<string, unknown>): Reply {
  return { status: 200, body: { code: "x", errors: [], product, result: { id: "product_found" }, status: "success", warnings: [] } };
}
const NOT_FOUND: Reply = { status: 404, body: { code: "x", errors: [], result: { id: "product_not_found" }, status: "failure", warnings: [] } };

/** An adapter whose server gives `replies` in turn, and whose clock moves only when the adapter waits. */
function setup(replies: readonly Reply[]) {
  const asked: { url: string; headers: Record<string, string>; at: number }[] = [];
  let time = 1_000_000;
  const waits: number[] = [];
  const fetch: Fetch = (url, init) => {
    const reply = replies[Math.min(asked.length, replies.length - 1)];
    asked.push({ url, headers: init.headers, at: time });
    if (reply === undefined || reply.throws === true) {
      return Promise.reject(new Error("offline"));
    }
    return Promise.resolve({
      status: reply.status,
      headers: { get: (name: string) => (name === "retry-after" ? (reply.retryAfter ?? null) : null) },
      json: () => (reply.notJson === true ? Promise.reject(new Error("not json")) : Promise.resolve(reply.body)),
    });
  };
  const source = createOpenFoodFacts({
    baseUrl: "https://off.test",
    version: "1.2.3",
    fetch,
    now: () => time,
    sleep: (milliseconds) => {
      waits.push(milliseconds);
      time += milliseconds;
      return Promise.resolve();
    },
  });
  return { source, asked, waits };
}

test("a found product becomes a suggestion in the household's language, with its size and categories", async () => {
  const { source, asked } = setup([
    found({ code: "5449000000996", product_name: "Test Cola", product_name_nl: "Test Cola NL", lang: "en", brands: "Testco, Other", product_quantity: 330, product_quantity_unit: "ml", categories_tags: ["en:beverages", "en:colas"] }),
  ]);
  expect(await source.lookupBarcode("5449000000996", "nl")).toEqual({
    status: "found",
    product: { barcode: "5449000000996", name: "Test Cola NL", name_language: "nl", brand: "Testco", measure: "ml", package_size: 330, category_tags: ["en:beverages", "en:colas"], nutrition: null },
  });
  expect(asked).toHaveLength(1);
  expect(asked[0]?.url).toBe("https://off.test/api/v3.6/product/5449000000996?fields=code%2Cproduct_name%2Clang%2Cbrands%2Cproduct_quantity%2Cproduct_quantity_unit%2Ccategories_tags%2Ccountries_tags%2Cnutrition%2Cproduct_name_nl");
  // No contact, no personal detail: the app's name and version only.
  expect(asked[0]?.headers["user-agent"]).toBe("Gramstock/1.2.3");
});

test("without a name in the household's language, the product's own name is used and its language is said", async () => {
  const { source } = setup([found({ code: "12345678", product_name: "Testbrot", lang: "de", product_quantity: "500", product_quantity_unit: "g" })]);
  expect(await source.lookupBarcode("12345678", "nl")).toEqual({
    status: "found",
    product: { barcode: "12345678", name: "Testbrot", name_language: "de", brand: null, measure: "g", package_size: 500, category_tags: [], nutrition: null },
  });
});

test("a product with only its code is found, with nothing guessed", async () => {
  const { source } = setup([found({ code: "9780000000002" })]);
  expect(await source.lookupBarcode("9780000000002", "en")).toEqual({
    status: "found",
    product: { barcode: "9780000000002", name: null, name_language: null, brand: null, measure: null, package_size: null, category_tags: [], nutrition: null },
  });
});

test("a size in a unit other than g and ml, or not a positive number, is left out", async () => {
  const { source } = setup([found({ product_name: "A", product_quantity: 2, product_quantity_unit: "kg" }), found({ product_name: "B", product_quantity: 0, product_quantity_unit: "g" }), found({ product_name: "C", product_quantity: "lots", product_quantity_unit: "g" })]);
  for (const barcode of ["11111111", "22222222", "33333333"]) {
    const answer = await source.lookupBarcode(barcode, "en");
    expect(answer.status === "found" && answer.product.package_size).toBeNull();
    expect(answer.status === "found" && answer.product.measure).toBeNull();
  }
});

test("an unknown barcode is not found, and is asked only once", async () => {
  const { source, asked } = setup([NOT_FOUND]);
  expect(await source.lookupBarcode("4999999999991", "en")).toEqual({ status: "not_found" });
  expect(await source.lookupBarcode("4999999999991", "en")).toEqual({ status: "not_found" });
  expect(asked).toHaveLength(1);
});

test("a barcode that is not digits is never sent", async () => {
  const { source, asked } = setup([NOT_FOUND]);
  expect(await source.lookupBarcode("ABC-123", "en")).toEqual({ status: "not_found" });
  expect(asked).toHaveLength(0);
});

test("requests go one at a time, at least four seconds apart, and a repeated barcode waiting in line is asked once", async () => {
  const { source, asked } = setup([found({ product_name: "A" }), found({ product_name: "B" })]);
  const answers = await Promise.all([source.lookupBarcode("11111111", "en"), source.lookupBarcode("22222222", "en"), source.lookupBarcode("11111111", "en")]);
  expect(answers.map((answer) => answer.status)).toEqual(["found", "found", "found"]);
  expect(asked.map((request) => request.url.slice(0, 40))).toHaveLength(2);
  expect((asked[1]?.at ?? 0) - (asked[0]?.at ?? 0)).toBeGreaterThanOrEqual(4000);
});

test("429 and 503 are tried again after waiting, as the server advises or 2, 4, 8 seconds", async () => {
  const { source, asked, waits } = setup([{ status: 429, retryAfter: "7" }, { status: 503 }, found({ product_name: "A" })]);
  expect((await source.lookupBarcode("11111111", "en")).status).toBe("found");
  expect(asked).toHaveLength(3);
  expect(waits).toContain(7000);
  expect(waits).toContain(4000);
});

test("a server that stays busy gives up as unavailable, and the next try asks again", async () => {
  const { source, asked } = setup([{ status: 503 }]);
  expect(await source.lookupBarcode("11111111", "en")).toEqual({ status: "unavailable", reason: "busy" });
  expect(asked).toHaveLength(4);
  await source.lookupBarcode("11111111", "en");
  expect(asked).toHaveLength(8);
});

test("no network, an answer that is not JSON, one of the wrong shape and a server error are each unavailable, never not found", async () => {
  expect(await setup([{ status: 200, throws: true }]).source.lookupBarcode("11111111", "en")).toEqual({ status: "unavailable", reason: "network" });
  expect(await setup([{ status: 200, notJson: true }]).source.lookupBarcode("11111111", "en")).toEqual({ status: "unavailable", reason: "invalid_response" });
  expect(await setup([{ status: 200, body: { status: "success", product: "oops" } }]).source.lookupBarcode("11111111", "en")).toEqual({ status: "unavailable", reason: "invalid_response" });
  expect(await setup([{ status: 404, body: { status: "failure", result: { id: "something_else" } } }]).source.lookupBarcode("11111111", "en")).toEqual({ status: "unavailable", reason: "invalid_response" });
  expect(await setup([{ status: 500, body: {} }]).source.lookupBarcode("11111111", "en")).toEqual({ status: "unavailable", reason: "source_error" });
});

test("more lookups waiting than the queue holds are answered busy at once, and send nothing", async () => {
  const { source, asked } = setup([found({ product_name: "A" })]);
  const answers = await Promise.all(Array.from({ length: 8 }, (_, index) => source.lookupBarcode(String(11111111 + index), "en")));
  expect(answers.map((answer) => answer.status)).toEqual(["found", "found", "found", "found", "found", "unavailable", "unavailable", "unavailable"]);
  expect(asked).toHaveLength(5);
});

test("an answer with warnings, as for a padded 12-digit barcode, is a found product", async () => {
  const { source } = setup([{ status: 200, body: { code: "0012345678905", errors: [], product: { product_name: "Test Noodles" }, result: { id: "product_found" }, status: "success_with_warnings", warnings: [] } }]);
  expect(await source.lookupBarcode("012345678905", "en")).toMatchObject({ status: "found", product: { barcode: "012345678905", name: "Test Noodles" } });
});
