// Tests of taking packages out (D8, D9, D10) and of the order they are drawn in: opened first, then the
// soonest date, frozen last, and a "probably empty" package ahead of all of them.
import { expect, test } from "bun:test";
import { FoodId, MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { day, makeCategory, makeProduct, newFixture, refusal, setRemaining, setShelfLife } from "./support.ts";
import type { Fixture } from "./support.ts";

async function stocked(fixture: Fixture, product: FoodId, date: string | null): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, date: date === null ? null : day(date) });
  return id;
}

const act = () => ({ movement_id: newId(MovementId) });

async function order(fixture: Fixture, product: FoodId): Promise<PackageId[]> {
  return (await fixture.stock.listPackages(fixture.home, { product_id: product, include_removed: false })).map((row) => row.id);
}

test("D7, D8: packages are drawn opened first, then soonest date, frozen last, no date after dated ones", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await setShelfLife(fixture, milk, { frozen_days: 100 });
  const late = await stocked(fixture, milk, "2026-04-20");
  const soon = await stocked(fixture, milk, "2026-04-01");
  const openedLate = await stocked(fixture, milk, "2026-05-01");
  await fixture.stock.openPackage(fixture.home, { ...act(), package_id: openedLate });
  const frozen = await stocked(fixture, milk, "2026-03-05");
  await fixture.stock.freezePackage(fixture.home, { ...act(), package_id: frozen });

  expect(await order(fixture, milk)).toEqual([openedLate, soon, late, frozen]);
});

test("D7: a package with no date comes after dated ones; the oldest package breaks a tie", async () => {
  const fixture = newFixture();
  const salt = await makeProduct(fixture, "Test Salt");
  await setShelfLife(fixture, salt, { date_type: "none" });
  const first = await stocked(fixture, salt, null);
  const second = await stocked(fixture, salt, null);
  expect(await order(fixture, salt)).toEqual([first, second]);

  const rice = await makeProduct(fixture, "Test Rice");
  const early = await stocked(fixture, rice, "2026-06-01");
  const sameDay = await stocked(fixture, rice, "2026-06-01");
  expect(await order(fixture, rice)).toEqual([early, sameDay]);
});

test("D8: scanning a product out removes the package the deductions would draw from next, whatever amount is left", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const sealed = await stocked(fixture, milk, "2026-04-01");
  const opened = await stocked(fixture, milk, "2026-04-20");
  await fixture.stock.openPackage(fixture.home, { ...act(), package_id: opened });
  await setRemaining(fixture, opened, 300);

  const removed = await fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk });
  expect(removed).toMatchObject({ id: opened, removed_as: "used_up" });
  expect<string | null>(removed.removed_at).toBe("2026-03-01T10:00:00.000Z");
  expect<number>(removed.remaining).toBe(300_000); // what was left stays on the removed package
  expect(await order(fixture, milk)).toEqual([sealed]);
});

test("D8: a scan-out logs the amount that was left on the package: the drift it corrected", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const id = await stocked(fixture, milk, "2026-04-01");
  await setRemaining(fixture, id, 300);
  const movement = act();
  await fixture.stock.scanOut(fixture.home, { ...movement, product_id: milk });
  const log = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect(log.map((entry) => entry.kind)).toEqual(["add", "remove"]);
  expect(log[1]).toMatchObject({ id: movement.movement_id, person_id: fixture.home.person });
  expect<number | null | undefined>(log[1]?.amount).toBe(300_000);
});

test("D9: a scan-out can be marked binned; it is used up by default", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  await stocked(fixture, milk, "2026-04-01");
  await stocked(fixture, milk, "2026-04-02");
  expect((await fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk })).removed_as).toBe("used_up");
  expect((await fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk, removed_as: "binned" })).removed_as).toBe("binned");
});

test("D10: a package at 0 stays listed as probably empty, ahead of the others, and is the next one a scan-out removes", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const soon = await stocked(fixture, milk, "2026-03-05");
  const empty = await stocked(fixture, milk, "2026-06-01");
  await setRemaining(fixture, empty, 0);

  const listed = await fixture.stock.listPackages(fixture.home, { product_id: milk, include_removed: false });
  expect(listed.map((row) => row.id)).toEqual([empty, soon]);
  expect(listed[0]?.removed_at).toBeNull();

  expect((await fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk })).id).toBe(empty);
  expect(await order(fixture, milk)).toEqual([soon]);
});

test("D8: tapping a package out removes that one, not the next in line", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const soon = await stocked(fixture, milk, "2026-03-05");
  const later = await stocked(fixture, milk, "2026-06-01");
  const removed = await fixture.stock.removePackage(fixture.home, { ...act(), package_id: later, removed_as: "binned" });
  expect(removed).toMatchObject({ id: later, removed_as: "binned" });
  expect(await order(fixture, milk)).toEqual([soon]);
});

test("D8: removed packages are left out of the list unless asked for, and can't be changed or removed again", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const id = await stocked(fixture, milk, "2026-04-01");
  await fixture.stock.removePackage(fixture.home, { ...act(), package_id: id });
  expect(await order(fixture, milk)).toEqual([]);
  expect((await fixture.stock.listPackages(fixture.home, { product_id: milk, include_removed: true })).map((row) => row.id)).toEqual([id]);
  const gone = { code: "package_removed", package_id: id } as const;
  expect(await refusal(() => fixture.stock.removePackage(fixture.home, { ...act(), package_id: id }))).toEqual(gone);
  expect(await refusal(() => fixture.stock.openPackage(fixture.home, { ...act(), package_id: id }))).toEqual(gone);
  expect(await refusal(() => fixture.stock.freezePackage(fixture.home, { ...act(), package_id: id }))).toEqual(gone);
  expect(await refusal(() => fixture.stock.thawPackage(fixture.home, { ...act(), package_id: id }))).toEqual(gone);
});

test("D8: scanning out a product with nothing to remove is refused", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  expect(await refusal(() => fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk }))).toEqual({ code: "no_package_to_remove", product_id: milk });
  await stocked(fixture, milk, "2026-04-01");
  await fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk });
  expect(await refusal(() => fixture.stock.scanOut(fixture.home, { ...act(), product_id: milk }))).toEqual({ code: "no_package_to_remove", product_id: milk });
});

test("rule 6.9: sending the same scan-out again removes nothing more; the movement ID can't be used for another product or action", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { measure: "ml", size: 1000 });
  const juice = await makeProduct(fixture, "Test Juice", { measure: "ml", size: 1000 });
  await stocked(fixture, milk, "2026-04-01");
  await stocked(fixture, milk, "2026-04-02");
  const juiceId = await stocked(fixture, juice, "2026-04-02");
  const movement = act();

  const first = await fixture.stock.scanOut(fixture.home, { ...movement, product_id: milk });
  expect(await fixture.stock.scanOut(fixture.home, { ...movement, product_id: milk })).toEqual(first);
  expect(await order(fixture, milk)).toHaveLength(1);
  expect(await refusal(() => fixture.stock.scanOut(fixture.home, { ...movement, product_id: juice }))).toEqual({ code: "movement_id_in_use", movement_id: movement.movement_id });
  expect(await refusal(() => fixture.stock.removePackage(fixture.home, { ...movement, package_id: juiceId }))).toEqual({ code: "movement_id_in_use", movement_id: movement.movement_id });

  const tap = act();
  const tapped = await fixture.stock.removePackage(fixture.home, { ...tap, package_id: juiceId });
  expect(await fixture.stock.removePackage(fixture.home, { ...tap, package_id: juiceId })).toEqual(tapped);
});

test("scanning out needs a product; a category, a missing food or another household's product is refused; an archived product still can be", async () => {
  const fixture = newFixture();
  const pasta = makeCategory(fixture, "Test Pasta");
  const old = await makeProduct(fixture, "Test Old");
  await stocked(fixture, old, "2026-04-01");
  fixture.catalog.archive(fixture.home, old);
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.stock.scanOut(fixture.home, { ...act(), product_id: pasta }))).toEqual({ code: "not_a_product", food_id: pasta });
  expect(await refusal(() => fixture.stock.scanOut(fixture.home, { ...act(), product_id: missing }))).toEqual({ code: "food_not_found", food_id: missing });
  expect(await refusal(() => fixture.stock.scanOut(fixture.other, { ...act(), product_id: old }))).toEqual({ code: "food_not_found", food_id: old });
  expect((await fixture.stock.scanOut(fixture.home, { ...act(), product_id: old })).removed_at).not.toBeNull();
});

test("B9a: once its packages are gone a food can be marked not stocked", async () => {
  const fixture = newFixture();
  const water = await makeProduct(fixture, "Test Water");
  await stocked(fixture, water, "2026-04-01");
  expect(await refusal(() => fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true }))).toEqual({ code: "food_has_packages", food_id: water });
  await fixture.stock.scanOut(fixture.home, { ...act(), product_id: water });
  await fixture.stock.setNotStocked(fixture.home, { food_id: water, not_stocked: true });
});

test("removing needs stock:write", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const id = await stocked(fixture, milk, "2026-04-01");
  const readOnly = { ...fixture.home, permissions: ["catalog:read", "stock:read"] } as const;
  expect(await refusal(() => fixture.stock.removePackage(readOnly, { ...act(), package_id: id }))).toEqual({ code: "permission_denied", permission: "stock:write" });
  expect(await refusal(() => fixture.stock.scanOut(readOnly, { ...act(), product_id: milk }))).toEqual({ code: "permission_denied", permission: "stock:write" });
});
