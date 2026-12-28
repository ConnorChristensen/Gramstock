// Tests of correcting a package by hand (D18): the amount left and the date, what is logged, and what it does to undoing a cook.
import { expect, test } from "bun:test";
import { CookId, MovementId, newId, PackageId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { day, makeProduct, newFixture, refusal, setShelfLife } from "./support.ts";
import type { Fixture } from "./support.ts";

async function stocked(fixture: Fixture, product: FoodId, amount: number | null = null): Promise<PackageId> {
  const id = newId(PackageId);
  await fixture.stock.addPackages(fixture.home, { ids: [id], product_id: product, amount, date: day("2026-09-01") });
  return id;
}

const act = () => ({ movement_id: newId(MovementId) });

test("D18: less than a full sealed package opens it, with the opened shelf life, and logs what it had", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { size: 1000, measure: "ml" });
  await setShelfLife(fixture, milk, { opened_days: 5 });
  const id = await stocked(fixture, milk);
  const input = { ...act(), package_id: id, amount: 600 };
  const changed = await fixture.stock.setPackageAmount(fixture.home, input);
  expect(changed).toMatchObject({ remaining: 600_000, size: 1_000_000, opened_at: "2026-03-01T10:00:00.000Z", date: "2026-03-06" });
  const log = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect(log.map((entry) => entry.kind).sort()).toEqual(["add", "open", "set_amount"]);
  expect(log.find((entry) => entry.kind === "set_amount")).toMatchObject({ amount: 1_000_000 });
  // Sending it again changes nothing.
  expect(await fixture.stock.setPackageAmount(fixture.home, input)).toEqual(changed);
});

test("D18: a full amount leaves it sealed; more than full, or nothing, is refused", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk", { size: 1000, measure: "ml" });
  const id = await stocked(fixture, milk);
  expect(await fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 1000 })).toMatchObject({ opened_at: null });
  expect(await refusal(() => fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 1001 }))).toEqual({ code: "amount_exceeds_size", package_id: id });
  expect((await refusal(() => fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 0 }))).code).toBe("invalid_input");
});

test("D18, B3: the most that can be typed is the product's size as it is now, which the package takes", async () => {
  const fixture = newFixture();
  const chocolate = await makeProduct(fixture, "Test Chocolate", { size: 30 });
  const id = await stocked(fixture, chocolate);
  fixture.catalog.setPackageSize(fixture.home, chocolate, 300);
  expect(await refusal(() => fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 301 }))).toEqual({ code: "amount_exceeds_size", package_id: id });
  const changed = await fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 150 });
  expect(changed).toMatchObject({ remaining: 150_000, size: 300_000 });
  expect(changed.opened_at).not.toBeNull();
});

test("D18: a loose package takes any amount, and its size follows", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice", { loose: true });
  const id = await stocked(fixture, rice, 500);
  expect(await fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 800 })).toMatchObject({ size: 800_000, remaining: 800_000, opened_at: null });
});

test("D18: a date typed by hand counts as printed and keeps the one before; a food that doesn't expire has none", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk");
  const id = await stocked(fixture, milk);
  expect(await fixture.stock.setPackageDate(fixture.home, { ...act(), package_id: id, date: day("2026-04-02") })).toMatchObject({ date: "2026-04-02", date_origin: "printed" });
  const log = await fixture.stock.listMovements(fixture.home, { package_id: id });
  expect(log.find((entry) => entry.kind === "set_date")).toMatchObject({ previous_date: "2026-09-01" });
  await setShelfLife(fixture, milk, { date_type: "none" });
  expect((await refusal(() => fixture.stock.setPackageDate(fixture.home, { ...act(), package_id: id, date: day("2026-04-03") }))).code).toBe("food_does_not_expire");
});

test("D18, F8a: undoing a cook adds nothing back on top of an amount typed since", async () => {
  const fixture = newFixture();
  const cream = await makeProduct(fixture, "Test Cream", { size: 200 });
  const id = await stocked(fixture, cream);
  const cook = newId(CookId);
  const [before] = await fixture.stock.listPackages(fixture.home, { product_id: cream });
  await fixture.stock.applyDeductions(fixture.home, { cook_id: cook, deductions: [{ package_id: id, amount: 50, expected_updated_at: before?.updated_at ?? expect.unreachable("no package") }] });
  fixture.advance(60_000);
  await fixture.stock.setPackageAmount(fixture.home, { ...act(), package_id: id, amount: 120 });
  await fixture.stock.undoCook(fixture.home, { cook_id: cook });
  const [after] = await fixture.stock.listPackages(fixture.home, { product_id: cream });
  expect(after).toMatchObject({ remaining: 120_000 });
  expect(after?.opened_at).not.toBeNull();
});
