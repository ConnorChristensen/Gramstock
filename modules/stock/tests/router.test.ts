// Tests of stock's HTTP API at the contract: the router called through a typed in-process client, with
// every response checked by its schema (oRPC validates outputs; the explicit parses below show it). Paths,
// methods and statuses over real HTTP are tested in the host, which serves them.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import { StockError } from "@gramstock/stock-contract/errors";
import { refusalNameOf, stockRefusals } from "@gramstock/stock-contract/routes";
import { AvailableWire, DeductionPlanWire, ExpiryListWire, MovementWire, PackageWire, ShortfallWire } from "@gramstock/stock-contract/wire";
import { CookId, FoodId, MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { createStockRouter, refuseInvalidInput } from "../src/router.ts";
import { day, makeProduct, newFixture } from "./support.ts";
import type { Fixture } from "./support.ts";

function clientFor(fixture: Fixture, request = fixture.home) {
  return createRouterClient(createStockRouter(fixture.stock), { context: { request }, interceptors: [refuseInvalidInput] });
}

/** The refusal an HTTP call came back with: its name, status and stock's code. */
async function refused(work: () => Promise<unknown>): Promise<{ name: string; status: number; error: StockError }> {
  try {
    await work();
  } catch (error) {
    if (error instanceof ORPCError && error.defined) {
      return { name: String(error.code), status: error.status, error: StockError.parse(error.data) };
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}

test("a package's life through the API: amounts go out as plain numbers in g or ml", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const milk = await makeProduct(fixture, "Test Milk 1.5 L", { measure: "ml", size: 1500.25 });
  const lasts = (amount: number) => ({ amount, unit: "day" as const });
  await client.setFoodShelfLife({ food_id: milk, expected_updated_at: null, pick: { kind: "own", values: { date_type: "best_before", opened: lasts(5), frozen: lasts(90), thawed: lasts(2) } } });
  expect((await client.effectiveShelfLife({ food_id: milk })).pick).toBe("own");

  const id = newId(PackageId);
  const [added] = await client.addPackages({ ids: [id], product_id: milk, date: day("2026-09-01") });
  expect(JSON.stringify(PackageWire.parse(added))).toBe(JSON.stringify(added));
  expect(added?.size).toBe(1500.25);
  expect(added?.remaining).toBe(1500.25);

  const opened = await client.openPackage({ movement_id: newId(MovementId), package_id: id });
  expect(opened.opened_at).not.toBeNull();
  const frozen = await client.freezePackage({ movement_id: newId(MovementId), package_id: id });
  expect(frozen.frozen).toBe(true);
  const thawed = await client.thawPackage({ movement_id: newId(MovementId), package_id: id });
  expect(thawed.frozen).toBe(false);

  const listed = await client.listPackages({});
  expect(listed.map((row) => row.id)).toEqual([id]);
  const movements = await client.listMovements({ package_id: id });
  expect(movements.map((row) => MovementWire.parse(row).kind)).toEqual(["add", "open", "freeze", "thaw"]);
  expect(movements[0]?.amount).toBe(1500.25);
  expect(movements[1]?.amount).toBeNull();

  const available = await client.available({ food_id: milk });
  expect(AvailableWire.parse(available)).toEqual(available);
  expect(available.status === "stocked" && available.amount).toBe(1500.25);

  const removed = await client.removePackage({ movement_id: newId(MovementId), package_id: id, removed_as: "binned" });
  expect(removed.removed_as).toBe("binned");
  expect((await client.listPackages({})).length).toBe(0);
  expect((await client.listPackages({ include_removed: true })).length).toBe(1);
});

test("scanning in and out, with a barcode on the wire", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const rice = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  fixture.catalog.addBarcode(fixture.home, "4000000000001", rice);
  const scanned = await client.scanIn({ barcode: "4000000000001", id: newId(PackageId), date: day("2026-09-01") });
  expect(scanned.added_via).toBe("scan");
  const out = await client.scanOut({ movement_id: newId(MovementId), product_id: rice });
  expect<string | undefined>(out.id).toBe(scanned.id);
  expect(await client.inStockProducts({ among: [rice] })).toEqual([]);
});

test("the expiry list carries its packages' amounts as numbers and the household's today", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const rice = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  await client.addPackages({ ids: [newId(PackageId)], product_id: rice, date: day("2026-02-20") });
  const list = await client.expiryList({ within_days: 3 });
  expect(ExpiryListWire.parse(list)).toEqual(list);
  expect<string>(list.today).toBe("2026-03-01");
  expect(list.items.map((item) => item.status)).toEqual(["overdue"]);
  expect(list.items[0]?.package.remaining).toBe(500);
});

test("settings and not-stocked answer without a body", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  expect(await client.householdSettings()).toEqual({ reminder_time: null, printed_date_order: "dmy", expiring_soon_days: 7, updated_at: null });
  const updated = await client.updateHouseholdSettings({ expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: "08:30" });
  expect(updated.reminder_time).toBe("08:30");
  const water = await makeProduct(fixture, "Test Tap Water");
  expect(await client.setNotStocked({ food_id: water, not_stocked: true })).toBeNull();
  expect((await client.available({ food_id: water })).status).toBe("not_stocked");
});

test("each kind of refusal has its own status, and carries stock's code and parameters", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const missing = newId(PackageId);
  expect(await refused(() => client.openPackage({ movement_id: newId(MovementId), package_id: missing }))).toEqual({
    name: "NOT_FOUND",
    status: 404,
    error: { code: "package_not_found", package_id: missing },
  });
  const rice = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  const id = newId(PackageId);
  await client.addPackages({ ids: [id], product_id: rice, date: day("2026-09-01") });
  const clash = await refused(() => client.addPackages({ ids: [id], product_id: rice, date: day("2026-10-01") }));
  expect(clash).toEqual({ name: "CONFLICT", status: 409, error: { code: "package_id_in_use", package_id: id } });
  const noDate = await refused(() => client.addPackages({ ids: [newId(PackageId)], product_id: rice }));
  expect(noDate).toEqual({ name: "REFUSED", status: 422, error: { code: "date_required", product_id: rice } });
  const readOnly = clientFor(fixture, { ...fixture.home, permissions: ["stock:read", "catalog:read"] });
  expect((await refused(() => readOnly.scanOut({ movement_id: newId(MovementId), product_id: rice }))).name).toBe("FORBIDDEN");
  const unknownFood = newId(FoodId);
  expect((await refused(() => client.available({ food_id: unknownFood }))).status).toBe(404);
});

test("an input the schema refuses is a bad request with the field and the schema's code, not a sentence", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const rice = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  expect(await refused(() => client.addPackages({ ids: [], product_id: rice }))).toEqual({
    name: "BAD_REQUEST",
    status: 400,
    error: { code: "invalid_input", field: "ids", reason: "too_small" },
  });
  expect((await refused(() => client.expiryList({ within_days: 400 }))).error).toEqual({ code: "invalid_input", field: "within_days", reason: "too_big" });
  // An amount with more than 3 decimals is refused with the amount's code, never rounded.
  const loose = await makeProduct(fixture, "Test Loose Rice", { size: null, loose: true });
  const amount = await refused(() => client.addPackages({ ids: [newId(PackageId)], product_id: loose, amount: 0.0005, date: day("2026-09-01") }));
  expect(amount).toEqual({ name: "BAD_REQUEST", status: 400, error: { code: "invalid_amount", field: "amount", reason: "too_many_decimals" } });
});

test("every named refusal has a status, and a code maps to one", () => {
  expect(Object.keys(stockRefusals).sort()).toEqual(["BAD_REQUEST", "CONFLICT", "FORBIDDEN", "NOT_FOUND", "REFUSED"]);
  for (const option of StockError.options) {
    const code = option.shape.code.value;
    expect(code.length).toBeGreaterThan(0);
  }
  expect(refusalNameOf({ code: "package_already_open", package_id: newId(PackageId) })).toBe("CONFLICT");
});

test("events are served through the API", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const rice = await makeProduct(fixture, "Test Rice 500 g", { size: 500 });
  await client.addPackages({ ids: [newId(PackageId)], product_id: rice, date: day("2026-09-01") });
  const types = (await client.listEvents({})).map((event) => event.type);
  expect(types).toEqual(["stock.package.changed"]);
});

test("cooking through the API: plan, apply, undo, amounts as plain numbers (F8, F8a)", async () => {
  const fixture = newFixture();
  const client = clientFor(fixture);
  const rice = await makeProduct(fixture, "Test Rice", { size: 500 });
  const id = newId(PackageId);
  await client.addPackages({ ids: [id], product_id: rice, date: day("2026-09-01") });

  const plan = await client.planDeductions({ lines: [{ food_id: rice, amount: 600.5 }] });
  expect(DeductionPlanWire.parse(plan)).toEqual(plan);
  const [food] = plan.foods;
  if (food?.status !== "stocked") {
    throw new Error("expected a stocked food");
  }
  expect([food.needed, food.short, food.deductions[0]?.amount]).toEqual([600.5, 100.5, 500]);

  const cook = newId(CookId);
  const deductions = food.deductions.map((entry) => ({ package_id: entry.package.id, amount: entry.amount, expected_updated_at: entry.package.updated_at }));
  const [drawn] = await client.applyDeductions({ cook_id: cook, deductions, shortfalls: [{ food_id: rice, amount: food.short }] });
  expect(drawn?.remaining).toBe(0);
  expect((await client.listShortfalls()).map((row) => ShortfallWire.parse(row).amount)).toEqual([100.5]);

  await client.undoCook({ cook_id: cook });
  expect((await client.listPackages({}))[0]?.remaining).toBe(500);

  await client.applyDeductions({ cook_id: newId(CookId), deductions: [], shortfalls: [] });
  const stale = await refused(() => client.applyDeductions({ cook_id: newId(CookId), deductions }));
  expect([stale.status, stale.error.code]).toEqual([409, "package_changed_since_read"]);
});
