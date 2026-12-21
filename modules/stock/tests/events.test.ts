// Tests of stock's events (ERD rule 6.12, section 12): every change a household can see saves one event
// with the change, a repeated request that changes nothing saves none, a refused call saves none, and
// each household reads only its own, oldest first, kept 30 days.
import { expect, test } from "bun:test";
import type { StockEvent } from "@gramstock/stock-contract/events";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { day, makeCategory, makeProduct, newFixture, refusal, setShelfLife } from "./support.ts";
import type { Fixture } from "./support.ts";

async function allEvents(fixture: Fixture): Promise<StockEvent[]> {
  return fixture.stock.listEvents(fixture.home, { limit: 1000 });
}

/** The types of the events `work` publishes, in order. */
async function published(fixture: Fixture, work: () => Promise<unknown>): Promise<string[]> {
  const before = (await allEvents(fixture)).length;
  await work();
  fixture.advance(1);
  return (await allEvents(fixture)).slice(before).map((event) => event.type);
}

test("every package change publishes one stock.package.changed with the product; repeating it publishes none", async () => {
  const fixture = newFixture();
  const sauce = await makeProduct(fixture, "Test Sauce 400 g", { size: 400 });
  await setShelfLife(fixture, sauce, { date_type: "best_before", opened_days: 5, frozen_days: 100, thawed_days: 2 });
  const id = newId(PackageId);
  const act = (kind: "openPackage" | "freezePackage" | "thawPackage", movement = newId(MovementId)) => () =>
    fixture.stock[kind](fixture.home, { movement_id: movement, package_id: id });
  const add = () => fixture.stock.addPackages(fixture.home, { ids: [id], product_id: sauce, date: day("2026-09-01") });

  expect(await published(fixture, add)).toEqual(["stock.package.changed"]);
  expect(await published(fixture, add)).toEqual([]);
  const opened = newId(MovementId);
  expect(await published(fixture, act("openPackage", opened))).toEqual(["stock.package.changed"]);
  expect(await published(fixture, act("openPackage", opened))).toEqual([]);
  expect(await published(fixture, act("freezePackage"))).toEqual(["stock.package.changed"]);
  expect(await published(fixture, act("thawPackage"))).toEqual(["stock.package.changed"]);
  const removed = newId(MovementId);
  const remove = () => fixture.stock.removePackage(fixture.home, { movement_id: removed, package_id: id });
  expect(await published(fixture, remove)).toEqual(["stock.package.changed"]);
  expect(await published(fixture, remove)).toEqual([]);

  // The shelf-life settings made before the package also published one; the package's own events name it and its product.
  const events = (await allEvents(fixture)).filter((event) => event.type === "stock.package.changed");
  expect(events).toHaveLength(5);
  expect(events.every((event) => event.subject === id)).toBe(true);
  expect(events.every((event) => event.data["product_id"] === sauce)).toBe(true);
});

test("a multipack scan publishes one event per package, a scan-out one for the package it takes", async () => {
  const fixture = newFixture();
  const cola = await makeProduct(fixture, "Test Cola 330 ml", { measure: "ml", size: 330 });
  fixture.catalog.addBarcode(fixture.home, "4000000000006", cola, 3);
  const ids = [newId(PackageId), newId(PackageId), newId(PackageId)];
  const scan = () => fixture.stock.scanIn(fixture.home, { barcode: "4000000000006", ids, date: day("2026-09-01") });
  expect(await published(fixture, scan)).toEqual(["stock.package.changed", "stock.package.changed", "stock.package.changed"]);
  expect(await published(fixture, scan)).toEqual([]);
  const movement = newId(MovementId);
  const out = () => fixture.stock.scanOut(fixture.home, { movement_id: movement, product_id: cola });
  expect(await published(fixture, out)).toEqual(["stock.package.changed"]);
  expect(await published(fixture, out)).toEqual([]);
});

test("shelf-life settings, household settings and not-stocked each publish one event; repeats publish none", async () => {
  const fixture = newFixture();
  const flour = await makeProduct(fixture, "Test Flour", { dateType: null });
  const set = () =>
    fixture.stock.setFoodShelfLife(fixture.home, { food_id: flour, expected_updated_at: null, date_type: "best_before", sealed_days: 30 });
  expect(await published(fixture, set)).toEqual(["stock.shelf_life.changed"]);
  expect(await published(fixture, set)).toEqual([]);
  const clear = () => fixture.stock.clearFoodShelfLife(fixture.home, { food_id: flour });
  expect(await published(fixture, clear)).toEqual(["stock.shelf_life.changed"]);
  expect(await published(fixture, clear)).toEqual([]);

  const settings = () => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "cautious" });
  expect(await published(fixture, settings)).toEqual(["stock.settings.changed"]);
  expect(await published(fixture, settings)).toEqual([]);

  const water = await makeProduct(fixture, "Test Tap Water");
  const mark = () => fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
  expect(await published(fixture, mark)).toEqual(["stock.not_stocked.changed"]);
  expect(await published(fixture, mark)).toEqual([]);
  const unmark = () => fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: false });
  expect(await published(fixture, unmark)).toEqual(["stock.not_stocked.changed"]);
  expect(await published(fixture, unmark)).toEqual([]);
  const category = makeCategory(fixture, "Test Pantry");
  expect(await published(fixture, () => fixture.stock.setNotStocked(fixture.home, { food_id: category, not_stocked: true }))).toEqual(["stock.not_stocked.changed"]);
});

test("a refused call saves no event", async () => {
  const fixture = newFixture();
  const sauce = await makeProduct(fixture, "Test Sauce 400 g", { size: 400 });
  const before = (await allEvents(fixture)).length;
  const error = await refusal(() => fixture.stock.openPackage(fixture.home, { movement_id: newId(MovementId), package_id: newId(PackageId) }));
  expect(error.code).toBe("package_not_found");
  expect(await refusal(() => fixture.stock.addPackages(fixture.home, { ids: [newId(PackageId)], product_id: sauce, date: null }))).toMatchObject({ code: "date_required" });
  expect(await allEvents(fixture)).toHaveLength(before);
});

test("events come oldest first, can be read after an ID and in pages", async () => {
  const fixture = newFixture();
  const sauce = await makeProduct(fixture, "Test Sauce 400 g", { size: 400 });
  for (let count = 0; count < 3; count += 1) {
    await fixture.stock.addPackages(fixture.home, { ids: [newId(PackageId)], product_id: sauce, date: day("2026-09-01") });
  }
  const all = await allEvents(fixture);
  expect(all.length).toBeGreaterThanOrEqual(4);
  expect(all.map((event) => event.id)).toEqual([...all.map((event) => event.id)].sort());
  const firstPage = await fixture.stock.listEvents(fixture.home, { limit: 2 });
  expect(firstPage).toEqual(all.slice(0, 2));
  expect(await fixture.stock.listEvents(fixture.home, { after: firstPage[1]?.id ?? null, limit: 1000 })).toEqual(all.slice(2));
});

test("A6: a household reads only its own events", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Test Sauce 400 g", { size: 400 });
  expect(await fixture.stock.listEvents(fixture.other, {})).toEqual([]);
  expect((await allEvents(fixture)).every((event) => event.household === fixture.home.household)).toBe(true);
});

test("reading events needs stock:read", async () => {
  const fixture = newFixture();
  const noRead = { ...fixture.home, permissions: ["stock:write" as const] };
  expect(await refusal(() => fixture.stock.listEvents(noRead, {}))).toEqual({ code: "permission_denied", permission: "stock:read" });
});

test("events older than 30 days are deleted, newer ones kept", async () => {
  const fixture = newFixture();
  const sauce = await makeProduct(fixture, "Test Sauce 400 g", { size: 400 });
  await fixture.stock.addPackages(fixture.home, { ids: [newId(PackageId)], product_id: sauce, date: day("2026-09-01") });
  fixture.advance(29 * 86_400_000);
  await fixture.stock.addPackages(fixture.home, { ids: [newId(PackageId)], product_id: sauce, date: day("2026-09-01") });
  fixture.advance(2 * 86_400_000);
  // makeProduct also saved a shelf-life event on day 0, so two events are old and one is recent.
  expect(await fixture.stock.pruneEvents()).toBe(2);
  expect(await allEvents(fixture)).toHaveLength(1);
  expect(await fixture.stock.pruneEvents()).toBe(0);
});
