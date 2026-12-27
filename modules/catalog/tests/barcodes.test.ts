// Tests of barcodes (B3): unique, several per product, packages per scan of at least 1
// (a multipack's outer barcode adds several packages), and also on loose products (B4: a shop may label loose goods).
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

test("B3: a product can have several barcodes, each with the amount of its package", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: sprouts, amount: 500 });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000002", product_id: sprouts, amount: 750 });
  const listed = await fixture.catalog.listBarcodes(fixture.home, { id: sprouts });
  expect<string[]>(listed.map((row) => row.barcode)).toEqual(["4000000000001", "4000000000002"]);
  expect<(number | null)[]>(listed.map((row) => row.amount)).toEqual([500_000, 750_000]);
});

test("B3: a packaged product's barcode needs an amount, above zero and with at most 3 decimals", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: sprouts }))).toEqual({ code: "barcode_needs_amount", food_id: sprouts });
  for (const amount of [0, -1, 1.0001]) {
    expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: sprouts, amount }))).toMatchObject({ field: "amount" });
  }
  expect(await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" })).toBeNull();
});

test("B4: a loose product's barcode takes no amount, and making a product loose clears its barcodes' amounts", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const made = await fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Beans", measure: "g" });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: id, amount: 400 });
  await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: made.food.updated_at, loose: true });
  expect((await fixture.catalog.listBarcodes(fixture.home, { id }))[0]?.amount).toBeNull();
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000002", product_id: id, amount: 400 }))).toEqual({ code: "loose_barcode_has_no_amount", food_id: id });
});

test("B3: a barcode belongs to one product in the household; the refusal names the owner", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const juice = await makeProduct(fixture, "Test Juice");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk, amount: 100 });
  const error = await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: juice, amount: 100 }));
  expect(error).toMatchObject({ code: "barcode_taken", barcode: "4000000000001", product_id: milk });
  expect((await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" }))?.product.food.id).toBe(milk);
});

test("setting the same barcode again changes nothing; with another amount it updates it", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola");
  const first = await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola, amount: 330 });
  fixture.advance(5000);
  expect(await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola, amount: 330 })).toEqual(first);
  const updated = await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola, amount: 500 });
  expect<number | null>(updated.amount).toBe(500_000);
  expect(updated.created_at).toBe(first.created_at);
  expect(updated.updated_at > first.updated_at).toBe(true);
});

test("removing a barcode frees it for another product; removing a missing one is fine", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const juice = await makeProduct(fixture, "Test Juice");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk, amount: 100 });
  await fixture.catalog.removeBarcode(fixture.home, { barcode: "4000000000001" });
  await fixture.catalog.removeBarcode(fixture.home, { barcode: "4000000000001" });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: juice, amount: 100 });
  expect((await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" }))?.product.food.id).toBe(juice);
});

test("an unknown barcode is not found, and a barcode with a space in it is refused", async () => {
  const fixture = newFixture();
  expect(await fixture.catalog.findByBarcode(fixture.home, { barcode: "999" })).toBeNull();
  const milk = await makeProduct(fixture, "Test Milk");
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "40000 00001", product_id: milk, amount: 100 }))).toMatchObject({
    code: "invalid_input",
    field: "barcode",
  });
});

test("barcodes go only on products that are not archived", async () => {
  const fixture = newFixture();
  const category = await makeCategory(fixture, "Test Pasta");
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "1", product_id: category, amount: 100 }))).toEqual({ code: "not_a_product", food_id: category });

  const old = await makeProduct(fixture, "Test Old");
  await fixture.catalog.archiveFood(fixture.home, { id: old });
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "3", product_id: old, amount: 100 }))).toEqual({ code: "food_archived", food_id: old });
});

test("the barcode of an archived product still resolves to it, and stays taken", async () => {
  const fixture = newFixture();
  const old = await makeProduct(fixture, "Test Old");
  const fresh = await makeProduct(fixture, "Test New");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: old, amount: 100 });
  await fixture.catalog.archiveFood(fixture.home, { id: old });
  const found = await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" });
  expect(found?.product.food.archived_at).not.toBeNull();
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: fresh, amount: 100 }))).toMatchObject({ code: "barcode_taken" });
});

test("B4: a loose product can have a barcode, and a scan finds it marked loose", async () => {
  const fixture = newFixture();
  const loose = newId(FoodId);
  await fixture.catalog.createFood(fixture.home, { kind: "product", id: loose, name: "Test Bananas", measure: "g", loose: true });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "2000000000017", product_id: loose });
  const found = await fixture.catalog.findByBarcode(fixture.home, { barcode: "2000000000017" });
  expect(found?.product.kind === "product" && found.product.product.loose).toBe(true);
});
