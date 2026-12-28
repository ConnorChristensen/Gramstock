import { expect, test } from "bun:test";
import { FoodId, PackageId, newId } from "@gramstock/shared/ids";
import { productName } from "../src/product-name.ts";
import { buildItems, buildRows, categoriesAt, daysBetween, factsOf, passes, sortRows, sum, topLevel, type PackageRow, type Product, type Row, type Status, type Tree } from "../src/stock-model.ts";

const [dark, milkBar, bread, chocolate, baking, snacks] = [newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId)];
const darkChocolate = newId(FoodId);
const milkChocolate = newId(FoodId);

const products = new Map<FoodId, Product>([
  [dark, { name: "Test Dark", measure: "g", brand: "Test Brand", size: 100 }],
  [milkBar, { name: "Test Crème bar", measure: "g", brand: null, size: 200 }],
  [bread, { name: "Test Bread", measure: "g", brand: null, size: null }],
]);
// Dark chocolate is in Chocolate and Baking, milk chocolate in Chocolate only, and Chocolate in Snacks.
const tree: Tree = {
  names: new Map([[darkChocolate, "Test Dark chocolate"], [milkChocolate, "Test Milk chocolate"], [chocolate, "Test Chocolate"], [baking, "Test Baking"], [snacks, "Test Snacks"]]),
  parents: new Map([[darkChocolate, [chocolate, baking]], [milkChocolate, [chocolate]], [chocolate, [snacks]]]),
};
const memberships = [
  { category_id: darkChocolate, member_id: dark },
  { category_id: milkChocolate, member_id: milkBar },
];

function pack(productId: FoodId, over: Partial<PackageRow> = {}): PackageRow {
  return { id: newId(PackageId), product_id: productId, size: 1000, remaining: 1000, opened_at: null, frozen: false, date: null, date_origin: "printed", ...over };
}

const none = new Map<PackageId, Status | null>();
const itemsOf = (packs: readonly PackageRow[]) => buildItems(packs, products, tree, memberships);
const names = (rows: readonly Row[]) => rows.map((row) => row.name).sort();

test("level 0 is a row per product; level 1 groups by the categories a product is directly in", () => {
  const items = itemsOf([pack(dark), pack(milkBar), pack(bread)]);
  expect(names(buildRows(items, 0, tree, none).rows)).toEqual(["Test Bread", "Test Crème bar", "Test Dark"]);
  expect(names(buildRows(items, 1, tree, none).rows)).toEqual(["Test Bread", "Test Dark chocolate", "Test Milk chocolate"]);
});

test("each broader level swaps a category for its parents, up to the top, and says when a product counts twice", () => {
  const items = itemsOf([pack(dark), pack(milkBar)]);
  expect(topLevel(items, tree)).toBe(3);
  const second = buildRows(items, 2, tree, none);
  expect(names(second.rows)).toEqual(["Test Baking", "Test Chocolate"]);
  expect(second.countedTwice).toBe(true);
  expect(names(buildRows(items, 3, tree, none).rows)).toEqual(["Test Baking", "Test Snacks"]);
  const [first] = items;
  expect(first === undefined ? [] : [...categoriesAt(first, 3, tree)].sort()).toEqual([snacks, baking].sort());
});

test("a category row holding only part of what is in stock under it is marked", () => {
  const snackBar = newId(FoodId);
  const items = buildItems(
    [pack(dark), pack(snackBar)],
    new Map([...products, [snackBar, { name: "Test Snack", measure: "g", brand: null, size: 1 }]]),
    tree,
    [...memberships, { category_id: snacks, member_id: snackBar }],
  );
  const rows = buildRows(items, 1, tree, none).rows;
  expect(rows.find((row) => row.categoryId === snacks)?.partial).toBe(true);
  expect(rows.find((row) => row.categoryId === darkChocolate)?.partial).toBe(false);
});

test("without categories there is nothing broader than the products themselves", () => {
  expect(topLevel(itemsOf([pack(bread)]), tree)).toBe(1);
});

test("a row sums what is left, counts open packages, and takes the earliest date, the worst status and how many have it", () => {
  const sealed = pack(dark, { date: "2027-02-01" });
  const opened = pack(dark, { remaining: 300, opened_at: "2026-12-20T10:00:00.000Z", date: "2026-12-25", frozen: true });
  const empty = pack(dark, { remaining: 0, date: "2026-01-01" });
  const statuses = new Map<PackageId, Status | null>([[opened.id, "expiring_soon"], [empty.id, "expired"]]);
  const [row] = buildRows(itemsOf([sealed, opened, empty]), 0, tree, statuses).rows;
  expect(row?.facts).toEqual({ amounts: [{ measure: "g", amount: 1300 }], counted: 2, packages: 3, opened: 1, frozen: true, nextDate: "2026-12-25", nextDateEstimated: false, status: "expiring_soon", statusCount: 1 });
});

test("C11: the next date counts as estimated only when every package with it was worked out", () => {
  const facts = (...packs: PackageRow[]) => buildRows(itemsOf(packs), 0, tree, none).rows[0]?.facts;
  const worked = pack(dark, { date: "2026-12-25", date_origin: "default" });
  expect(facts(worked, pack(dark, { date: "2027-02-01" }))?.nextDateEstimated).toBe(true);
  expect(facts(worked, pack(dark, { date: "2026-12-25" }))?.nextDateEstimated).toBe(false);
});

test("a food the catalog did not answer for is left out, and a food of only empty packages has no amount", () => {
  const rows = buildRows(itemsOf([pack(newId(FoodId)), pack(bread, { remaining: 0 })]), 0, tree, none).rows;
  expect(rows.map((row) => row.name)).toEqual(["Test Bread"]);
  expect(rows[0]?.facts.amounts).toEqual([]);
});

test("sorting goes either way, by name in the language's order or by date with the soonest first and no date last", () => {
  const rows = buildRows(itemsOf([pack(dark, { date: "2027-03-01" }), pack(bread), pack(milkBar, { date: "2026-12-30" })]), 0, tree, none).rows;
  const sorted = (by: "name" | "date", ascending: boolean) => sortRows(rows, { by, ascending }, "en").map((row) => row.name);
  expect(sorted("name", true)).toEqual(["Test Bread", "Test Crème bar", "Test Dark"]);
  expect(sorted("date", true)).toEqual(["Test Crème bar", "Test Dark", "Test Bread"]);
  expect(sorted("date", false)).toEqual(["Test Bread", "Test Dark", "Test Crème bar"]);
});

test("search finds a row by its name, or a product's name or brand in it, ignoring case and accents", () => {
  const old = pack(dark, { date: "2026-01-01" });
  const [row] = buildRows(itemsOf([old]), 1, tree, new Map([[old.id, "overdue"]])).rows;
  if (row === undefined) {
    throw new Error("expected a row");
  }
  expect(passes(row, "dark choc", "all")).toBe(true);
  expect(passes(row, "  BRAND ", "all")).toBe(true);
  expect(passes(row, "bread", "all")).toBe(false);
  expect(passes(row, "", "overdue")).toBe(true);
  expect(passes(row, "", "expired")).toBe(false);
});

test("B19: a product is named with its size and brand, leaving out what it lacks", () => {
  expect<string | undefined>([dark, milkBar, bread].map((id) => products.get(id)).map((product) => (product === undefined ? "" : productName("{name} - {amount} - ({brand})", product, "en"))).join("|")).toBe(
    "Test Dark - 100 g - (Test Brand)|Test Crème bar - 200 g|Test Bread",
  );
});

test("whole days between two dates, negative once passed, unaffected by the time zone", () => {
  expect(daysBetween("2026-12-21", "2026-12-24")).toBe(3);
  expect(daysBetween("2026-12-21", "2026-12-21")).toBe(0);
  expect(daysBetween("2026-12-21", "2026-12-18")).toBe(-3);
  expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
});

test("sums keep three decimals without crumbs", () => {
  expect(sum([0.1, 0.2])).toBe(0.3);
  expect(sum([])).toBe(0);
});

test("B8: a category's total converts a product measured the other way by its density", () => {
  const oil = newId(FoodId);
  const packages = [pack(oil, { remaining: 1000 })];
  const product: Product = { name: "Test Oil", measure: "ml", brand: null, size: 1000, density: 0.9 };
  const item = { id: oil, product, packages, categories: [] };
  expect(factsOf([item], new Map(), "g").amounts).toEqual([{ measure: "g", amount: 900 }]);
  expect(factsOf([item], new Map()).amounts).toEqual([{ measure: "ml", amount: 1000 }]);
  expect(factsOf([{ ...item, product: { ...product, density: null } }], new Map(), "g").amounts).toEqual([{ measure: "ml", amount: 1000 }]);
});
