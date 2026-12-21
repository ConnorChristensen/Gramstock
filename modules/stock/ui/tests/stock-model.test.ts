import { expect, test } from "bun:test";
import { FoodId, PackageId, newId } from "@gramstock/shared/ids";
import { buildRows, daysBetween, passes, sortRows, sum, type PackageRow, type Product, type Status } from "../src/stock-model.ts";

const milk = newId(FoodId);
const rice = newId(FoodId);
const crème = newId(FoodId);
const products = new Map<FoodId, Product>([
  [milk, { name: "Test Milk 1 L", measure: "ml" }],
  [rice, { name: "Test Rice", measure: "g" }],
  [crème, { name: "Test Crème fraîche", measure: "g" }],
]);

function pack(productId: FoodId, over: Partial<PackageRow> = {}): PackageRow {
  return { id: newId(PackageId), product_id: productId, size: 1000, remaining: 1000, opened_at: null, frozen: false, date: null, ...over };
}

test("a row sums what is left, counts open packages and takes the earliest date and the worst status", () => {
  const sealed = pack(milk, { date: "2027-02-01" });
  const opened = pack(milk, { remaining: 300, opened_at: "2026-12-20T10:00:00.000Z", date: "2026-12-25" });
  const empty = pack(milk, { remaining: 0, date: "2026-01-01" });
  const statuses = new Map<PackageId, Status | null>([[opened.id, "expiring_soon"], [sealed.id, null], [empty.id, "expired"]]);
  const rows = buildRows([sealed, opened, empty], products, statuses, false);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.amount).toBe(1300);
  expect(rows[0]?.opened).toBe(1);
  expect(rows[0]?.nextDate).toBe("2026-12-25");
  expect(rows[0]?.status).toBe("expiring_soon");
  expect(rows[0]?.packages).toHaveLength(3);
});

test("frozen and not-frozen packages of one food make a row in each section", () => {
  const fresh = pack(milk);
  const frozen = pack(milk, { frozen: true });
  const none = new Map<PackageId, Status | null>();
  expect(buildRows([fresh, frozen], products, none, false).map((row) => row.packages.length)).toEqual([1]);
  expect(buildRows([fresh, frozen], products, none, true).map((row) => row.packages.length)).toEqual([1]);
  expect(buildRows([fresh, frozen], products, none, true)[0]?.key).not.toBe(buildRows([fresh, frozen], products, none, false)[0]?.key);
});

test("a food the catalog did not answer for is left out, and a food of only empty packages has no amount", () => {
  const unknown = newId(FoodId);
  const empty = pack(rice, { remaining: 0 });
  const rows = buildRows([pack(unknown), empty], products, new Map(), false);
  expect(rows.map((row) => row.productId)).toEqual([rice]);
  expect(rows[0]?.amount).toBe(0);
  expect(rows[0]?.nextDate).toBeNull();
});

test("sorting by name follows the language, and sorting by date puts the soonest first and no date last", () => {
  const rows = buildRows(
    [pack(milk, { date: "2027-03-01" }), pack(rice), pack(crème, { date: "2026-12-30" })],
    products,
    new Map(),
    false,
  );
  expect(sortRows(rows, "name", "en").map((row) => row.product.name)).toEqual(["Test Crème fraîche", "Test Milk 1 L", "Test Rice"]);
  expect(sortRows(rows, "date", "en").map((row) => row.product.name)).toEqual(["Test Crème fraîche", "Test Milk 1 L", "Test Rice"]);
  const reversed = buildRows([pack(rice, { date: "2026-12-01" }), pack(milk, { date: "2027-03-01" })], products, new Map(), false);
  expect(sortRows(reversed, "date", "en").map((row) => row.product.name)).toEqual(["Test Rice", "Test Milk 1 L"]);
});

test("search ignores case and accents, and the status filter keeps only that status", () => {
  const statuses = new Map<PackageId, Status | null>();
  const old = pack(crème, { date: "2026-01-01" });
  statuses.set(old.id, "overdue");
  const [row] = buildRows([old], products, statuses, false);
  if (row === undefined) {
    throw new Error("expected a row");
  }
  expect(passes(row, "CREME", "all")).toBe(true);
  expect(passes(row, "  fraiche ", "all")).toBe(true);
  expect(passes(row, "milk", "all")).toBe(false);
  expect(passes(row, "", "overdue")).toBe(true);
  expect(passes(row, "", "expired")).toBe(false);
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
