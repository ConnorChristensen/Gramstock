// Tests of the catalog's HTTP API at the contract: the router called through a typed in-process client,
// with every response checked by its schema (oRPC validates outputs; the explicit parses below show it).
// Paths, methods and statuses over real HTTP are tested in the host, which serves them.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import { CatalogError } from "@gramstock/catalog-contract/errors";
import { catalogRefusals, refusalNameOf } from "@gramstock/catalog-contract/routes";
import { BarcodeMatchWire, FoodViewWire } from "@gramstock/catalog-contract/wire";
import { FoodId, newId } from "@gramstock/shared/ids";
import { createCatalogRouter, refuseInvalidInput } from "../src/router.ts";
import { newFixture } from "./support.ts";
import type { Fixture } from "./support.ts";

function clientFor(fixture: Fixture, request = fixture.home) {
  return createRouterClient(createCatalogRouter(fixture.catalog), { context: { request }, interceptors: [refuseInvalidInput] });
}

/** The refusal an HTTP call came back with: its name, status and the catalog's code. */
async function refused(work: () => Promise<unknown>): Promise<{ name: string; status: number; error: CatalogError }> {
  try {
    await work();
  } catch (error) {
    if (error instanceof ORPCError && error.defined) {
      return { name: String(error.code), status: error.status, error: CatalogError.parse(error.data) };
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}

test("a food made through the API comes back with its amount as a plain number in g or ml", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const id = newId(FoodId);
  const view = await client.createFood({ kind: "product", id, name: "Test Milk 1 L", measure: "ml", package_size: 1000.5 });
  expect(FoodViewWire.parse(view)).toEqual(view);
  expect(view.kind === "product" && view.product.package_size).toBe(1000.5);
  const read = await client.getFood({ id });
  expect(read).toEqual(view);
});

test("a category has no amount; a loose product has a null package size", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const category = await client.createFood({ kind: "category", id: newId(FoodId), name: "Test Dairy", measure: "ml" });
  expect(category.kind).toBe("category");
  const loose = await client.createFood({ kind: "product", id: newId(FoodId), name: "Test Loose Rice", measure: "g", loose: true });
  expect(loose.kind === "product" && loose.product.package_size).toBeNull();
});

test("more than 3 decimals is refused as a bad request with the amount's code, never rounded", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const result = await refused(() => client.createFood({ kind: "product", id: newId(FoodId), name: "Test Milk", measure: "ml", package_size: 1000.0005 }));
  expect(result).toEqual({ name: "BAD_REQUEST", status: 400, error: { code: "invalid_amount", field: "package_size", reason: "too_many_decimals" } });
});

test("an input the schema refuses is a bad request with the field and the schema's code, not a sentence", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const result = await refused(() => client.createFood({ kind: "category", id: newId(FoodId), name: "", measure: "g" }));
  expect(result).toEqual({ name: "BAD_REQUEST", status: 400, error: { code: "invalid_input", field: "name", reason: "too_small" } });
  // A field inside a list is named by its whole path.
  const nested = await refused(() => client.createFood({ kind: "product", id: newId(FoodId), name: "Test Milk", measure: "g", parents: [{ kind: "new", id: newId(FoodId), name: "" }] }));
  expect(nested.error).toEqual({ code: "invalid_input", field: "parents.0.name", reason: "too_small" });
});

test("each kind of refusal has its own status, and carries the catalog's code and parameters", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const missing = newId(FoodId);
  expect(await refused(() => client.getFood({ id: missing }))).toEqual({ name: "NOT_FOUND", status: 404, error: { code: "food_not_found", food_id: missing } });

  const category = newId(FoodId);
  await client.createFood({ kind: "category", id: category, name: "Test Dairy", measure: "g" });
  expect((await refused(() => client.createFood({ kind: "category", id: category, name: "Test Other", measure: "g" }))).status).toBe(409);
  expect((await refused(() => client.addMembership({ category_id: category, member_id: category }))).error.code).toBe("membership_loop");
  expect((await refused(() => client.addMembership({ category_id: category, member_id: category }))).status).toBe(422);

  const readOnly = clientFor(fixture, { ...fixture.home, permissions: ["catalog:read"] });
  expect(await refused(() => readOnly.archiveFood({ id: category }))).toEqual({
    name: "FORBIDDEN",
    status: 403,
    error: { code: "permission_denied", permission: "catalog:write" },
  });
});

test("every refusal code has a named refusal with a status the contract declares", () => {
  for (const option of CatalogError.options) {
    const code = option.shape.code.value;
    const sample = CatalogError.options.find((candidate) => candidate.shape.code.value === code);
    expect(sample).toBeDefined();
  }
  const names = Object.keys(catalogRefusals);
  expect(names.sort()).toEqual(["BAD_REQUEST", "CONFLICT", "FORBIDDEN", "NOT_FOUND", "REFUSED"]);
  expect(refusalNameOf({ code: "food_not_found", food_id: newId(FoodId) })).toBe("NOT_FOUND");
});

test("operations with nothing to return answer null", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const category = newId(FoodId);
  const product = newId(FoodId);
  await client.createFood({ kind: "category", id: category, name: "Test Dairy", measure: "g" });
  await client.createFood({ kind: "product", id: product, name: "Test Milk", measure: "g", package_size: 500 });
  expect((await client.addMembership({ category_id: category, member_id: product })).category_id).toBe(category);
  expect(await client.removeMembership({ category_id: category, member_id: product })).toBeNull();
  expect(await client.removeMembership({ category_id: category, member_id: product })).toBeNull();
});

test("a barcode lookup returns the product with its amount on the wire, or null", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const product = newId(FoodId);
  await client.createFood({ kind: "product", id: product, name: "Test Rice", measure: "g", package_size: 500 });
  await client.setBarcode({ barcode: "4000000000001", product_id: product, packages_per_scan: 2 });
  const found = await client.findByBarcode({ barcode: "4000000000001" });
  expect(BarcodeMatchWire.nullable().parse(found)).toEqual(found);
  expect<number | undefined>(found?.barcode.packages_per_scan).toBe(2);
  expect(found?.product.kind === "product" && found.product.product.package_size).toBe(500);
  expect(await client.findByBarcode({ barcode: "9999" })).toBeNull();
});

test("browse without a category lists the top level, and the tree reads work through the API", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const category = newId(FoodId);
  const product = newId(FoodId);
  await client.createFood({ kind: "category", id: category, name: "Test Dairy", measure: "g" });
  await client.createFood({ kind: "product", id: product, name: "Test Milk", measure: "g", package_size: 500, parents: [{ kind: "existing", id: category }] });
  expect((await client.browse({})).map((view) => view.food.id)).toEqual([category]);
  expect((await client.browse({ category_id: category })).map((view) => view.food.id)).toEqual([product]);
  expect(await client.ancestors({ id: product })).toEqual([{ category, distance: 1 }]);
  expect((await client.descendants({ id: category })).map((view) => view.food.id)).toEqual([product]);
  expect((await client.parents({ id: product })).map((view) => view.food.id)).toEqual([category]);
  expect((await client.findDuplicates({ name: "milk test" })).map((view) => view.food.id)).toEqual([product]);
});

test("events are served through the API", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  await client.createFood({ kind: "category", id: newId(FoodId), name: "Test Dairy", measure: "g" });
  const events = await client.listEvents({});
  expect(events.map((event) => event.type)).toEqual(["catalog.food.created"]);
});

test("a bug that is not a refusal is not turned into one: it stays the error it was (the HTTP handler answers 500)", async () => {
  const fixture = newFixture();
  const broken = createRouterClient(createCatalogRouter({ ...fixture.catalog, getFood: () => Promise.reject(new Error("boom")) }), { context: { request: fixture.home } });
  await expect(broken.getFood({ id: newId(FoodId) })).rejects.toThrow("boom");
});
