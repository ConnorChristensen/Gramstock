// Tests of barcodes (B3): unique, several per product, packages per scan of at least 1
// (a multipack's outer barcode adds several packages), and also on loose products (B4: a shop may label loose goods).
import { expect, test } from "bun:test";
import { FoodId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

test("B3: a product can have several barcodes, each adding one package by default", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L");
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: milk });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000002", product_id: milk });
  const listed = await fixture.catalog.listBarcodes(fixture.home, { id: milk });
  expect<string[]>(listed.map((row) => row.barcode)).toEqual(["4000000000001", "4000000000002"]);
  expect<number[]>(listed.map((row) => row.packages_per_scan)).toEqual([1, 1]);
});

test("B3: a multipack's barcode adds several packages per scan", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola 330 ml");
  const sixPack = await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola, packages_per_scan: 6 });
  expect<number>(sixPack.packages_per_scan).toBe(6);
  const found = await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000006" });
  expect<number | undefined>(found?.barcode.packages_per_scan).toBe(6);
  expect(found?.product.food.id).toBe(cola);
});

test("B3: packages per scan below 1, or not a whole number, is refused", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola 330 ml");
  for (const bad of [0, -1, 1.5]) {
    const error = await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola, packages_per_scan: bad }));
    expect(error).toMatchObject({ code: "invalid_input", field: "packages_per_scan" });
  }
  expect(await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000006" })).toBeNull();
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

test("setting the same barcode again changes nothing; with another packages_per_scan it updates it", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola");
  const first = await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola });
  fixture.advance(5000);
  expect(await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola })).toEqual(first);
  const updated = await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000006", product_id: cola, packages_per_scan: 6 });
  expect<number>(updated.packages_per_scan).toBe(6);
  expect(updated.created_at).toBe(first.created_at);
  expect(updated.updated_at > first.updated_at).toBe(true);
});

test("B3: a barcode can have its own amount, changed or cleared by setting it again", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  const set = (barcode: string, amount?: number) => fixture.catalog.setBarcode(fixture.home, { barcode, product_id: sprouts, ...(amount === undefined ? {} : { amount }) });
  await set("4000000000001", 500);
  await set("4000000000002", 750);
  const amounts = async () => (await fixture.catalog.listBarcodes(fixture.home, { id: sprouts })).map((row) => (row.amount === null ? null : row.amount / 1000));
  expect(await amounts()).toEqual([500, 750]);
  await set("4000000000001", 450);
  await set("4000000000002");
  expect(await amounts()).toEqual([450, null]);
});

test("B3: a barcode's amount of zero, below zero or with more than 3 decimals is refused", async () => {
  const fixture = newFixture();
  const sprouts = await makeProduct(fixture, "Test Sprouts");
  for (const amount of [0, -1, 1.0001]) {
    expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: sprouts, amount }))).toMatchObject({ field: "amount" });
  }
  expect(await fixture.catalog.findByBarcode(fixture.home, { barcode: "4000000000001" })).toBeNull();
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

test("an unknown barcode is not found, and a barcode with a space in it is refused", async () => {
  const fixture = newFixture();
  expect(await fixture.catalog.findByBarcode(fixture.home, { barcode: "999" })).toBeNull();
  const milk = await makeProduct(fixture, "Test Milk");
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "40000 00001", product_id: milk }))).toMatchObject({
    code: "invalid_input",
    field: "barcode",
  });
});

test("barcodes go only on products that are not archived", async () => {
  const fixture = newFixture();
  const category = await makeCategory(fixture, "Test Pasta");
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "1", product_id: category }))).toEqual({ code: "not_a_product", food_id: category });

  const old = await makeProduct(fixture, "Test Old");
  await fixture.catalog.archiveFood(fixture.home, { id: old });
  expect(await refusal(() => fixture.catalog.setBarcode(fixture.home, { barcode: "3", product_id: old }))).toEqual({ code: "food_archived", food_id: old });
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

test("B4: a product with barcodes can be made loose, and a product can be made loose without a barcode", async () => {
  const fixture = newFixture();
  const id = newId(FoodId);
  const made = await fixture.catalog.createFood(fixture.home, { kind: "product", id, name: "Test Beans", measure: "g" });
  await fixture.catalog.setBarcode(fixture.home, { barcode: "4000000000001", product_id: id });
  const edited = await fixture.catalog.updateFood(fixture.home, { id, expected_updated_at: made.food.updated_at, loose: true });
  expect(edited.kind === "product" && edited.product.loose).toBe(true);
  expect(await fixture.catalog.listBarcodes(fixture.home, { id })).toHaveLength(1);
});
