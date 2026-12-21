// Tests of the expiring-soon, overdue and expired list (C1, D14), with the PRD's journey 8: a best-before
// yogurt past its date is overdue (check it), a use-by chicken past its date is expired (bin it).
import { expect, test } from "bun:test";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { contextFor, day, makeCategory, makeOtherProduct, makeProduct, newFixture, refusal, setRemaining, setShelfLife } from "./support.ts";
import type { Fixture } from "./support.ts";

// The clock stands at 2026-03-01 in every test below.
async function stocked(fixture: Fixture, product: FoodId, date: string | null): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, date: date === null ? null : day(date) });
  return id;
}

test("C1, D14, journey 8: a best-before yogurt past its date is overdue, a use-by chicken past its date is expired", async () => {
  const fixture = newFixture();
  const yogurt = await makeProduct(fixture, "Test Yogurt 500 g", { size: 500 });
  const chicken = await makeProduct(fixture, "Test Chicken 400 g", { size: 400 });
  await setShelfLife(fixture, yogurt, { date_type: "best_before" });
  await setShelfLife(fixture, chicken, { date_type: "use_by" });
  const yogurtId = await stocked(fixture, yogurt, "2026-02-27");
  const chickenId = await stocked(fixture, chicken, "2026-02-28");

  const list = await fixture.stock.expiryList(fixture.home, { within_days: 3 });
  expect<string>(list.today).toBe("2026-03-01");
  expect(list.items.map((item) => [item.package.id, item.status, item.date_type, item.days_left])).toEqual([
    [yogurtId, "overdue", "best_before", -2],
    [chickenId, "expired", "use_by", -1],
  ]);
});

test("D14: a package due today or within the asked-for days is expiring soon; later ones are not listed", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await setShelfLife(fixture, milk, { date_type: "use_by" });
  const today = await stocked(fixture, milk, "2026-03-01");
  const inThree = await stocked(fixture, milk, "2026-03-04");
  await stocked(fixture, milk, "2026-03-05");

  const list = await fixture.stock.expiryList(fixture.home, { within_days: 3 });
  expect(list.items.map((item) => [item.package.id, item.status, item.days_left])).toEqual([
    [today, "expiring_soon", 0],
    [inThree, "expiring_soon", 3],
  ]);
  expect((await fixture.stock.expiryList(fixture.home, { within_days: 0 })).items.map((item) => item.package.id)).toEqual([today]);
});

test("D14: the list is ordered by date, oldest first, and passed dates are listed whatever the window", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await setShelfLife(fixture, milk, { date_type: "best_before" });
  const later = await stocked(fixture, milk, "2026-03-03");
  const oldest = await stocked(fixture, milk, "2026-01-01");
  const middle = await stocked(fixture, milk, "2026-02-20");
  const list = await fixture.stock.expiryList(fixture.home, { within_days: 0 });
  expect(list.items.map((item) => item.package.id)).toEqual([oldest, middle]);
  expect((await fixture.stock.expiryList(fixture.home, { within_days: 5 })).items.map((item) => item.package.id)).toEqual([oldest, middle, later]);
});

test("C1: a package with no date, and a food that doesn't expire, never appear", async () => {
  const fixture = newFixture();
  const salt = await makeProduct(fixture, "Test Salt");
  const honey = await makeProduct(fixture, "Test Honey");
  await setShelfLife(fixture, salt, { date_type: "none" });
  await stocked(fixture, salt, null);
  // A package that kept a date from before its food stopped expiring is not listed either.
  await setShelfLife(fixture, honey, { date_type: "best_before" });
  await stocked(fixture, honey, "2020-01-01");
  await fixture.stock.clearFoodShelfLife(fixture.home, { food_id: honey });
  await setShelfLife(fixture, honey, { date_type: "none" });
  expect((await fixture.stock.expiryList(fixture.home, { within_days: 365 })).items).toEqual([]);
});

test("D10: removed and probably-empty packages are not listed", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await setShelfLife(fixture, milk, { date_type: "best_before" });
  const empty = await stocked(fixture, milk, "2026-02-01");
  const gone = await stocked(fixture, milk, "2026-02-02");
  const kept = await stocked(fixture, milk, "2026-02-03");
  await setRemaining(fixture, empty, 0);
  await fixture.stock.removePackage(fixture.home, { movement_id: newId(MovementId), package_id: gone });
  expect((await fixture.stock.expiryList(fixture.home, { within_days: 0 })).items.map((item) => item.package.id)).toEqual([kept]);
});

test("B6: the date type is inherited from a category", async () => {
  const fixture = newFixture();
  const meat = makeCategory(fixture, "Test Fresh Meat");
  const mince = await makeProduct(fixture, "Test Mince", { parents: [meat], dateType: null });
  await setShelfLife(fixture, meat, { date_type: "use_by" });
  const id = await stocked(fixture, mince, "2026-02-27");
  const list = await fixture.stock.expiryList(fixture.home, { within_days: 0 });
  expect(list.items.map((item) => [item.package.id, item.status, item.date_type])).toEqual([[id, "expired", "use_by"]]);
});

test("D14: if a food's date type is lost after packages were added (cleared, or categories disagree), a passed date says so instead of guessing", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const chilled = makeCategory(fixture, "Test Chilled");
  const snacks = makeCategory(fixture, "Test Snacks");
  const dip = await makeProduct(fixture, "Test Dip", { parents: [chilled, snacks] });
  const riceId = await stocked(fixture, rice, "2026-02-27");
  const dipId = await stocked(fixture, dip, "2026-02-28");
  const soon = await stocked(fixture, rice, "2026-03-02");
  await fixture.stock.clearFoodShelfLife(fixture.home, { food_id: rice });
  await fixture.stock.clearFoodShelfLife(fixture.home, { food_id: dip });
  await setShelfLife(fixture, chilled, { date_type: "use_by" });
  await setShelfLife(fixture, snacks, { date_type: "best_before" });
  const list = await fixture.stock.expiryList(fixture.home, { within_days: 2 });
  expect(list.items.map((item) => [item.package.id, item.status, item.date_type])).toEqual([
    [riceId, "unknown_type", null],
    [dipId, "unknown_type", null],
    [soon, "expiring_soon", null],
  ]);
});

test("D14: opened and frozen packages are listed by the date they have now", async () => {
  const fixture = newFixture();
  const pesto = await makeProduct(fixture, "Test Pesto");
  await setShelfLife(fixture, pesto, { date_type: "best_before", opened_days: 1, frozen_days: 100 });
  const opened = await stocked(fixture, pesto, "2026-09-01");
  const frozen = await stocked(fixture, pesto, "2026-03-02");
  await fixture.stock.openPackage(fixture.home, { movement_id: newId(MovementId), package_id: opened });
  await fixture.stock.freezePackage(fixture.home, { movement_id: newId(MovementId), package_id: frozen });
  const list = await fixture.stock.expiryList(fixture.home, { within_days: 2 });
  expect(list.items.map((item) => [item.package.id, item.days_left])).toEqual([[opened, 1]]);
});

test("D14: today is the household's day: the same package is due today in Auckland and tomorrow in London", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await setShelfLife(fixture, milk, { date_type: "use_by" });
  const id = await stocked(fixture, milk, "2026-03-02");
  fixture.advance(10 * 3_600_000); // 20:00 UTC: already 2026-03-02 in Auckland
  const auckland = contextFor(fixture.home.household, undefined, "Pacific/Auckland");
  expect((await fixture.stock.expiryList(auckland, { within_days: 1 })).items.map((item) => [item.package.id, item.days_left])).toEqual([[id, 0]]);
  expect((await fixture.stock.expiryList(fixture.home, { within_days: 1 })).items.map((item) => [item.package.id, item.days_left])).toEqual([[id, 1]]);
});

test("A6: another household's packages are not listed", async () => {
  const fixture = newFixture();
  const theirs = await makeOtherProduct(fixture, "Test Theirs");
  await fixture.stock.addPackages(fixture.other, { ids: [newId(PackageId)], product_id: theirs, date: day("2020-01-01") });
  expect((await fixture.stock.expiryList(fixture.home, { within_days: 365 })).items).toEqual([]);
  expect((await fixture.stock.expiryList(fixture.other, { within_days: 365 })).items).toHaveLength(1);
});

test("the window is 0 to 365 whole days, and reading needs stock:read", async () => {
  const fixture = newFixture();
  for (const bad of [-1, 366, 1.5]) {
    expect(await refusal(() => fixture.stock.expiryList(fixture.home, { within_days: bad }))).toMatchObject({ code: "invalid_input", field: "within_days" });
  }
  const noStock = { ...fixture.home, permissions: ["catalog:read"] } as const;
  expect(await refusal(() => fixture.stock.expiryList(noStock, { within_days: 3 }))).toEqual({ code: "permission_denied", permission: "stock:read" });
});
