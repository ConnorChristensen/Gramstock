// Tests of what is in stock (D4, D10, B9a): a product's total and package count, a category's total over
// every product inside it counted once, packages that don't count, mixed measures, and the PRD's own
// examples (the two milks of D8, the chocolate of D4).
import { expect, test } from "bun:test";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { amountOf, day, makeCategory, makeOtherProduct, makeProduct, newFixture, packagesOf, refusal, setRemaining } from "./support.ts";
import type { Fixture } from "./support.ts";

async function stocked(fixture: Fixture, product: FoodId, date = "2026-06-01"): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, date: day(date) });
  return id;
}

const act = () => ({ movement_id: newId(MovementId) });

test("D4: a product's stock is the sum of its packages' remaining amounts and their number", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000 });
  await stocked(fixture, milk);
  await stocked(fixture, milk);
  const view = await fixture.stock.available(fixture.home, { food_id: milk });
  expect(view).toMatchObject({ status: "stocked", food_id: milk, measure: "ml", packages: 2, probably_empty: 0, left_out: [] });
  expect<number>(amountOf(view)).toBe(2_000_000);
});

test("D4: a food with nothing in stock has an amount of 0", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000 });
  const view = await fixture.stock.available(fixture.home, { food_id: milk });
  expect(view).toMatchObject({ status: "stocked", packages: 0, probably_empty: 0 });
  expect<number>(amountOf(view)).toBe(0);
});

test("D8, D4: two 1 L milks are 2 L; after 700 ml are used from one the total is 1.3 L; scanning one out removes the 300 ml package and leaves 1 L", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000 });
  const first = await stocked(fixture, milk, "2026-03-20");
  const second = await stocked(fixture, milk, "2026-03-20");
  const total = async () => {
    const view = await fixture.stock.available(fixture.home, { food_id: milk });
    return [amountOf(view), packagesOf(view)];
  };
  expect(await total()).toEqual([2_000_000, 2]);

  // Cooking will take 700 ml from the package it draws from, which is then open (D7). It is built later, so the result is set directly.
  await fixture.stock.openPackage(fixture.home, { ...act(), package_id: first });
  await setRemaining(fixture, first, 300);
  expect(await total()).toEqual([1_300_000, 2]);

  const removed = await fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk });
  expect(removed.id).toBe(first); // the 300 ml package, not the full one
  expect(await total()).toEqual([1_000_000, 1]);
  expect((await fixture.stock.listPackages(fixture.home, { product_id: milk, include_removed: false })).map((row) => row.id)).toEqual([second]);
});

test("D4: a category's stock is every product inside it, counted once even through two sub-categories", async () => {
  const fixture = newFixture();
  const chocolate = makeCategory(fixture, "Test Chocolate");
  const dark = makeCategory(fixture, "Test Dark", [chocolate]);
  const bars = makeCategory(fixture, "Test Bars", [chocolate]);
  const milk = await makeProduct(fixture, "Test Milk Bar 100 g", { size: 100, parents: [chocolate] });
  const darkBar = await makeProduct(fixture, "Test Dark Bar 150 g", { size: 150, parents: [dark, bars] }); // inside two sub-categories
  const bigBar = await makeProduct(fixture, "Test Big Bar 100 g", { size: 100, parents: [bars] });
  await stocked(fixture, milk);
  await stocked(fixture, darkBar);
  await stocked(fixture, bigBar);

  const view = await fixture.stock.available(fixture.home, { food_id: chocolate });
  // 350 g across 3 products: counted twice it would be 500 g.
  expect(view).toMatchObject({ status: "stocked", measure: "g", packages: 3, left_out: [] });
  expect<number>(amountOf(view)).toBe(350_000);
  const sub = await fixture.stock.available(fixture.home, { food_id: dark });
  expect<number>(amountOf(sub)).toBe(150_000);
});

test("D4: a category's total follows its products' packages as they are used up", async () => {
  const fixture = newFixture();
  const pasta = makeCategory(fixture, "Test Pasta");
  const penne = await makeProduct(fixture, "Test Penne 500 g", { size: 500, parents: [pasta] });
  const fusilli = await makeProduct(fixture, "Test Fusilli 500 g", { size: 500, parents: [pasta] });
  await stocked(fixture, penne);
  await stocked(fixture, fusilli);
  await fixture.stock.scanOut(fixture.home, { ...act(), product_id: penne });
  const view = await fixture.stock.available(fixture.home, { food_id: pasta });
  expect<number[]>([amountOf(view), packagesOf(view)]).toEqual([500_000, 1]);
});

test("D10: a probably-empty package is not stock, but is counted apart; a removed package is not counted at all", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000 });
  const full = await stocked(fixture, milk);
  const empty = await stocked(fixture, milk);
  const gone = await stocked(fixture, milk);
  await setRemaining(fixture, empty, 0);
  await fixture.stock.removePackage(fixture.home, { ...act(), package_id: gone });
  const view = await fixture.stock.available(fixture.home, { food_id: milk });
  expect(view).toMatchObject({ status: "stocked", packages: 1, probably_empty: 1 });
  expect<number>(amountOf(view)).toBe(1_000_000);
  expect(full).not.toBe(empty);
});

test("D4: frozen packages are stock too", async () => {
  const fixture = newFixture();
  const peas = await makeProduct(fixture, "Test Peas 450 g", { size: 450 });
  const id = await stocked(fixture, peas);
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id });
  const view = await fixture.stock.available(fixture.home, { food_id: peas });
  expect<number[]>([amountOf(view), packagesOf(view)]).toEqual([450_000, 1]);
});

test("B ERD: a product measured the other way from its category is left out of the total and named, when it has stock", async () => {
  const fixture = newFixture();
  const fats = makeCategory(fixture, "Test Fats"); // measured in g
  const butter = await makeProduct(fixture, "Test Butter 250 g", { size: 250, parents: [fats] });
  const oil = await makeProduct(fixture, "Test Oil 1 L", { measure: "ml", size: 1000, parents: [fats] });
  const lard = await makeProduct(fixture, "Test Lard", { measure: "ml", size: 500, parents: [fats] }); // no stock: nothing to name
  await stocked(fixture, butter);
  await stocked(fixture, oil);
  expect(lard).not.toBe(oil);

  const view = await fixture.stock.available(fixture.home, { food_id: fats });
  expect(view).toMatchObject({ status: "stocked", measure: "g", packages: 1, left_out: [{ product_id: oil, measure: "ml" }] });
  expect<number>(amountOf(view)).toBe(250_000);
});

test("B9a: a food that is not stocked is always available and has no total; stock of other foods is unaffected", async () => {
  const fixture = newFixture();
  const water = await makeProduct(fixture, "Test Water");
  const rice = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  await stocked(fixture, rice);
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
  expect(await fixture.stock.available(fixture.home, { food_id: water })).toEqual({ status: "not_stocked", food_id: water });
  expect((await fixture.stock.available(fixture.home, { food_id: rice })).status).toBe("stocked");
  const drinks = makeCategory(fixture, "Test Drinks");
  await fixture.stock.setNotStocked(fixture.home, { food_id: drinks, not_stocked: true });
  expect(await fixture.stock.available(fixture.home, { food_id: drinks })).toEqual({ status: "not_stocked", food_id: drinks });
});

test("A6: another household's packages are never counted", async () => {
  const fixture = newFixture();
  const mine = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  const theirs = await makeOtherProduct(fixture, "Test Their Rice", { size: 500 });
  await stocked(fixture, mine);
  await fixture.stock.addPackages(fixture.other, { ids: [newId(PackageId)], product_id: theirs, date: day("2026-06-01") });
  const view = await fixture.stock.available(fixture.home, { food_id: mine });
  expect<number>(packagesOf(view)).toBe(1);
  expect(await refusal(() => fixture.stock.available(fixture.home, { food_id: theirs }))).toEqual({ code: "food_not_found", food_id: theirs });
});

test("in_stock_products: those with a live, non-empty package, once each, in the order asked", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const milk = await makeProduct(fixture, "Test Milk");
  const empty = await makeProduct(fixture, "Test Empty");
  const gone = await makeProduct(fixture, "Test Gone");
  const never = await makeProduct(fixture, "Test Never");
  await stocked(fixture, rice);
  await stocked(fixture, milk);
  const emptyId = await stocked(fixture, empty);
  await setRemaining(fixture, emptyId, 0);
  const goneId = await stocked(fixture, gone);
  await fixture.stock.removePackage(fixture.home, { ...act(), package_id: goneId });
  const result = await fixture.stock.inStockProducts(fixture.home, { among: [milk, never, gone, rice, empty, milk] });
  expect(result).toEqual([milk, rice]);
  expect(await fixture.stock.inStockProducts(fixture.home, { among: [] })).toEqual([]);
  expect(await fixture.stock.inStockProducts(fixture.other, { among: [milk, rice] })).toEqual([]);
});

test("reading stock needs stock:read", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const noStock = { ...fixture.home, permissions: ["catalog:read"] } as const;
  expect(await refusal(() => fixture.stock.available(noStock, { food_id: rice }))).toEqual({ code: "permission_denied", permission: "stock:read" });
  expect(await refusal(() => fixture.stock.inStockProducts(noStock, { among: [rice] }))).toEqual({ code: "permission_denied", permission: "stock:read" });
});
