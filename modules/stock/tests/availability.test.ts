// Tests of what is in stock (D4, D10, B9a): a product's total and package count, a category's total over
// every product inside it counted once, packages that don't count, mixed measures, and the PRD's own
// examples (the two milks of D8, the chocolate of D4).
import { expect, test } from "bun:test";
import { CookId, FoodId, MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { amountOf, DAY, day, makeCategory, makeProduct, newFixture, packagesOf, refusal, setRemaining } from "./support.ts";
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

test("E8: holdings say which products an amount is made of, and how much of each is frozen", async () => {
  const fixture = newFixture();
  const beans = makeCategory(fixture, "Test Beans");
  const kidney = await makeProduct(fixture, "Test Kidney 400 g", { size: 400, parents: [beans] });
  const black = await makeProduct(fixture, "Test Black 400 g", { size: 400, parents: [beans] });
  const none = await makeProduct(fixture, "Test None 400 g", { size: 400, parents: [beans] });
  const frozen = await stocked(fixture, kidney);
  await stocked(fixture, kidney);
  await stocked(fixture, black);
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: frozen });

  const [category, product, empty] = await fixture.stock.availableMany(fixture.home, { food_ids: [beans, kidney, none, beans] });
  const held = (view: typeof category) => (view?.status === "stocked" ? view.holdings.map((holding): [string, number, number] => [holding.product_id, holding.amount, holding.frozen]) : null);
  expect(held(category)).toEqual([
    [kidney, 800_000, 400_000],
    [black, 400_000, 0],
  ]);
  expect(held(product)).toEqual([[kidney, 800_000, 400_000]]);
  expect(empty).toMatchObject({ status: "stocked", food_id: none, packages: 0, holdings: [] });
});

test("several foods at once: each once, in the order asked; an unknown one is refused", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const water = await makeProduct(fixture, "Test Water");
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
  const views = await fixture.stock.availableMany(fixture.home, { food_ids: [water, rice, water] });
  expect(views.map((view) => [view.food_id, view.status])).toEqual([[water, "not_stocked"], [rice, "stocked"]]);
  expect(await fixture.stock.availableMany(fixture.home, { food_ids: [] })).toEqual([]);
  const unknown = newId(FoodId);
  expect(await refusal(() => fixture.stock.availableMany(fixture.home, { food_ids: [rice, unknown] }))).toEqual({ code: "food_not_found", food_id: unknown });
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
});

test("reading stock needs stock:read", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const noStock = { ...fixture.home, permissions: ["catalog:read"] } as const;
  expect(await refusal(() => fixture.stock.available(noStock, { food_id: rice }))).toEqual({ code: "permission_denied", permission: "stock:read" });
  expect(await refusal(() => fixture.stock.inStockProducts(noStock, { among: [rice] }))).toEqual({ code: "permission_denied", permission: "stock:read" });
});

test("C1, E8: stock can be asked for without the expired packages, without any past their date, or without named ones", async () => {
  const fixture = newFixture();
  const chicken = await makeProduct(fixture, "Test Chicken", { size: 100, dateType: "use_by" });
  const beans = await makeProduct(fixture, "Test Beans", { size: 400 });
  const food_ids = [chicken, beans];
  const ids = [newId(PackageId), newId(PackageId), newId(PackageId)] as const;
  await fixture.stock.addPackages(fixture.home, { ids: [ids[0]], product_id: chicken, date: day("2026-02-28") });
  await fixture.stock.addPackages(fixture.home, { ids: [ids[1]], product_id: beans, date: day("2026-02-28") });
  await fixture.stock.addPackages(fixture.home, { ids: [ids[2]], product_id: beans, date: day("2026-03-01") });
  const grams = async (input: Omit<Parameters<typeof fixture.stock.availableMany>[1], "food_ids">) => (await fixture.stock.availableMany(fixture.home, { food_ids, ...input })).map((view) => amountOf(view) / 1000);
  expect(await grams({})).toEqual([100, 800]);
  expect(await grams({ dates: "not_expired" })).toEqual([0, 800]);
  expect(await grams({ dates: "in_date" })).toEqual([0, 400]);
  expect(await grams({ without: [ids[2]] })).toEqual([100, 400]);
});

test("F14: on a day to come, every package in the order cooking takes them today, and which are past their date by then", async () => {
  const fixture = newFixture();
  const greens = makeCategory(fixture, "Test Greens");
  const kale = await makeProduct(fixture, "Test Kale", { size: 100, parents: [greens], dateType: "use_by" });
  const peas = await makeProduct(fixture, "Test Peas", { size: 400, parents: [greens] });
  const water = await makeProduct(fixture, "Test Water");
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
  await stocked(fixture, kale, "2026-03-05");
  await stocked(fixture, kale, "2026-03-09");
  await stocked(fixture, peas, "2026-03-07");
  const frozen = await stocked(fixture, peas, "2026-03-20");
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: frozen });
  const empty = await stocked(fixture, peas, "2026-03-08");
  await setRemaining(fixture, empty, 0);

  const on = async (date: string) => fixture.stock.availableOn(fixture.home, { food_ids: [greens, kale, water], on: day(date) });
  const soon = await on("2026-03-07");
  expect(soon.foods.map((view) => (view.status === "stocked" ? amountOf(view) / 1000 : view.status))).toEqual([1000, 200, "not_stocked"]);
  const rows = (found: typeof soon) => found.lots.map((lot) => [lot.product_id, lot.frozen, lot.past]);
  expect(rows(soon)).toEqual([[kale, false, "expired"], [peas, false, null], [kale, false, null], [peas, true, null]]);
  expect(rows(await on("2026-03-08"))).toEqual([[kale, false, "expired"], [peas, false, "overdue"], [kale, false, null], [peas, true, null]]);
  expect(soon.lots.map((lot) => lot.past_today)).toEqual([null, null, null, null]);
  fixture.advance(5 * DAY);
  const later = await on("2026-03-07");
  expect(rows(later)).toEqual([[peas, false, null], [kale, false, null], [peas, true, null], [kale, false, "expired"]]);
  expect(later.lots.map((lot) => lot.past_today)).toEqual([null, null, null, "expired"]);
  const noStock = { ...fixture.home, permissions: ["catalog:read"] } as const;
  expect(await refusal(() => fixture.stock.availableOn(noStock, { food_ids: [kale], on: day("2026-03-07") }))).toEqual({ code: "permission_denied", permission: "stock:read" });
});

test("B8: a product measured the other way is converted with the density its category sets", async () => {
  const fixture = newFixture();
  const oils = makeCategory(fixture, "Test Oils"); // measured in g
  const oil = await makeProduct(fixture, "Test Oil 1 L", { measure: "ml", size: 1000, parents: [oils] });
  await stocked(fixture, oil);
  fixture.catalog.setDensity(oils, 0.9);

  const view = await fixture.stock.available(fixture.home, { food_id: oils });
  expect(view).toMatchObject({ status: "stocked", measure: "g", packages: 1, left_out: [], holdings: [{ product_id: oil, amount: 900_000, own_amount: 1_000_000 }] });
  expect<number>(amountOf(view)).toBe(900_000);
});

test("B8, D7: a need in grams is taken from an ml package as ml, and a bottle isn't counted twice", async () => {
  const fixture = newFixture();
  const oils = makeCategory(fixture, "Test Oils");
  const oil = await makeProduct(fixture, "Test Oil 1 L", { measure: "ml", size: 1000, parents: [oils] });
  await stocked(fixture, oil);
  fixture.catalog.setDensity(oils, 0.9);

  const plan = await fixture.stock.planDeductions(fixture.home, { lines: [{ food_id: oils, amount: 90 }] });
  expect(plan.foods).toMatchObject([{ measure: "g", needed: 90_000, short: 0, deductions: [{ amount: 100_000 }] }]);

  // 1000 ml: the 950 asked of the product itself leave 45 g for its category.
  const both = await fixture.stock.planDeductions(fixture.home, { lines: [{ food_id: oils, amount: 90 }, { food_id: oil, amount: 950 }] });
  expect(both.foods).toMatchObject([
    { short: 45_000, deductions: [{ amount: 50_000 }] },
    { short: 0, deductions: [{ amount: 950_000 }] },
  ]);

  // An amount that doesn't divide evenly into ml is not called short.
  const uneven = await fixture.stock.planDeductions(fixture.home, { lines: [{ food_id: oils, amount: 55 }] });
  expect(uneven.foods).toMatchObject([{ short: 0, deductions: [{ amount: 61_111 }] }]);
});

test("live_cooks: the cooks whose leftovers still have something in them", async () => {
  const fixture = newFixture();
  const dish = await makeProduct(fixture, "Test Stew", { loose: true });
  const [kept, emptied, never] = [newId(CookId), newId(CookId), newId(CookId)];
  const packages = [newId(PackageId), newId(PackageId)];
  for (const [index, cook_id] of [kept, emptied].entries()) {
    await fixture.stock.addPackages(fixture.home, { ids: [packages[index] ?? newId(PackageId)], product_id: dish, amount: 500, date: day("2026-05-30"), added_via: "cook", cook_id });
  }
  await setRemaining(fixture, packages[1] ?? expect.unreachable("a package"), 0);
  expect(await fixture.stock.liveCooks(fixture.home, { among: [never, emptied, kept, kept] })).toEqual([kept]);
});
