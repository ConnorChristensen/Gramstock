// Tests of barcodes (B3): unique, several per product, packages per scan of at least 1
// (a multipack's outer barcode adds several packages), and also on loose products (B4: a shop may label loose goods).
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

test("B3: a product can have several barcodes, listed the one added first first", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000002", product_id: sprouts });
  fixture.advance(1000);
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: sprouts });
  const listed = await fixture.catalog.listBarcodes(fixture.home, { id: sprouts });
  expect<string[]>(listed.map((row) => row.barcode)).toEqual(["4000000000002", "4000000000001"]);
  expect(await fixture.catalog.listAllBarcodes(fixture.home)).toEqual(listed);
});

test("B3: a saved barcode is 8 to 14 digits, and a scan of anything else is just unknown", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  for (const barcode of ["1234567", "123456789012345", "40000000000a1", "40000 00001"]) {
    expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode, product_id: sprouts }))).toMatchObject({ code: "invalid_input", field: "barcode" });
  }
  expect(await fixture.catalog.findByBarcode(fixture.home, { barcode: "999" })).toBeNull();
  await fixture.catalog.setBarcode(fixture.home, { barcode: "12345678", product_id: sprouts });
  await fixture.catalog.setBarcode(fixture.home, { barcode: " 12345678901234 ", product_id: sprouts });
  expect((await fixture.catalog.findByBarcode(fixture.home, { barcode: "12345678901234" }))?.product.food.id).toBe(sprouts);
});

test("B3: a barcode belongs to one product in the household; the refusal names the owner", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const juice = await makeProduct(fixture, "Test Juice");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk });
  const error = await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: juice }));
  expect(error).toMatchObject({ code: "barcode_taken", barcode: "4000000000001", product_id: milk });
  expect((await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" }))?.product.food.id).toBe(milk);
});

test("setting the same barcode again changes nothing", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola");
  const first = await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola });
  fixture.advance(1000);
  expect(await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola })).toEqual(first);
});

test("removing a barcode frees it for another product; removing a missing one is fine", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const juice = await makeProduct(fixture, "Test Juice");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk });
  await fixture.catalog.removeBarcode(fixture.home, { barcode: "4000000000001" });
  await fixture.catalog.removeBarcode(fixture.home, { barcode: "4000000000001" });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: juice });
  expect((await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" }))?.product.food.id).toBe(juice);
});

test("barcodes go only on products that are not archived", async () => {
  const fixture = newFixture();
  const category = await makeCategory(fixture, "Test Pasta");
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "40000001", product_id: category }))).toEqual({ code: "not_a_product", food_id: category });

  const old = await makeProduct(fixture, "Test Old");
  await fixture.catalog.archiveFood(fixture.home, { id: old });
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "40000003", product_id: old }))).toEqual({ code: "food_archived", food_id: old });
});

test("the barcode of an archived product still resolves to it, and stays taken", async () => {
  const fixture = newFixture();
  const old = await makeProduct(fixture, "Test Old");
  const fresh = await makeProduct(fixture, "Test New");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: old });
  await fixture.catalog.archiveFood(fixture.home, { id: old });
  const found = await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" });
  expect(found?.product.food.archived_at).not.toBeNull();
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: fresh }))).toMatchObject({ code: "barcode_taken" });
});

test("B4: a loose product can have a barcode, and a scan finds it marked loose", async () => {
  const fixture = newFixture();
  const loose = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, { kind: "product", id: loose, name: "Test Bananas", measure: "g", loose: true });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "2000000000017", product_id: loose });
  const found = await fixture.catalog.findByBarcode(fixture.home, { barcode: "2000000000017" });
  expect(found?.product.kind === "product" && found.product.product.loose).toBe(true);
});

test("B3: a replaced barcode's successor takes its place, also where two were added at once", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  const listed = async () => (await fixture.catalog.listBarcodes(fixture.home, { id: sprouts })).map((row): string => row.barcode);
  await fixture.catalog.setBarcode(fixture.home, { barcode: "40000001", product_id: sprouts });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "40000002", product_id: sprouts });
  fixture.advance(1000);
  const swap = { product_id: sprouts, barcode: "40000001", replacement: "40000009" };
  const made = await fixture.catalog.replaceBarcode(fixture.home, swap);
  expect(await listed()).toEqual(["40000009", "40000002"]);
  expect(await fixture.catalog.replaceBarcode(fixture.home, swap)).toEqual(made);
  expect(await listed()).toEqual(["40000009", "40000002"]);
  // Replaced by one of its own others, which moves.
  await fixture.catalog.replaceBarcode(fixture.home, { product_id: sprouts, barcode: "40000009", replacement: "40000002" });
  expect(await listed()).toEqual(["40000002"]);
});

test("B3: replacing with another product's barcode is refused and changes nothing", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const juice = await makeProduct(fixture, "Test Juice");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "40000001", product_id: milk });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "40000002", product_id: juice });
  expect(await refusal(() => fixture.catalog.replaceBarcode(fixture.home, { product_id: milk, barcode: "40000001", replacement: "40000002" }))).toMatchObject({ code: "barcode_taken", product_id: juice });
  expect(await fixture.catalog.listBarcodes(fixture.home, { id: milk })).toHaveLength(1);
});
