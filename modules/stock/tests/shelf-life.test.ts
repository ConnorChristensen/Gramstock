// Tests of named shelf lives and what each product picks (C2, C2b).
import { expect, test } from "bun:test";
import type { CreateShelfLifeInput } from "@gramstock/stock-contract/inputs";
import { newId, PackageId, ShelfLifeId } from "@gramstock/shared/ids";
import { contextFor, day, makeCategory, makeProduct, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

const CANS = { date_type: "best_before" as const, sealed: { amount: 2, unit: "month" as const }, opened: { amount: 3, unit: "day" as const } };

async function cans(fixture: Fixture, name = "Test Canned goods", values: Partial<CreateShelfLifeInput> = {}) {
  return fixture.stock.createShelfLife(fixture.home, { id: newId(ShelfLifeId), name, ...CANS, ...values });
}

async function pick(fixture: Fixture, food: Awaited<ReturnType<typeof makeProduct>>, shelf_life_id: ShelfLifeId) {
  const had = await fixture.stock.effectiveShelfLife(fixture.home, { food_id: food });
  return fixture.stock.setFoodShelfLife(fixture.home, { food_id: food, expected_updated_at: had.updated_at, pick: { kind: "shelf_life", shelf_life_id } });
}

async function added(fixture: Fixture, product_id: Awaited<ReturnType<typeof makeProduct>>) {
  const [row] = await fixture.stock.addPackages(fixture.home, { product_id, ids: [newId(PackageId)] });
  return row;
}

test("C2: a length keeps its unit and is saved as days, and a date is worked out from the days", async () => {
  const fixture = newFixture();
  const row = await cans(fixture);
  expect(row).toMatchObject({ name: "Test Canned goods", sealed_days: 60, sealed_unit: "month", opened_days: 3, opened_unit: "day", frozen_days: null, frozen_unit: null });
  const beans = await makeProduct(fixture, "Test Beans");
  expect(await pick(fixture, beans, row.id)).toMatchObject({ pick: "shelf_life", date_type: "best_before", shelf_life: { id: row.id } });
  expect((await added(fixture, beans))?.date).toBe(day("2026-04-30"));
});

test("C2: a product that picked nothing is asked for the date, best before", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  expect(await fixture.stock.effectiveShelfLife(fixture.home, { food_id: rice })).toEqual({ food_id: rice, pick: "ask", shelf_life: null, date_type: "best_before", updated_at: null });
  expect(await refusal(() => added(fixture, rice))).toEqual({ code: "date_required", product_id: rice });
});

test("C2: no two shelf lives share a name or values, and one that expires has a length", async () => {
  const fixture = newFixture();
  const first = await cans(fixture);
  expect(await refusal(() => cans(fixture, "test  canned GOODS", { opened: { amount: 9, unit: "day" } }))).toEqual({ code: "shelf_life_name_taken", shelf_life_id: first.id });
  expect(await refusal(() => cans(fixture, "Test Jars", { sealed: { amount: 60, unit: "day" } }))).toEqual({ code: "shelf_life_values_taken", shelf_life_id: first.id });
  expect(await refusal(() => fixture.stock.createShelfLife(fixture.home, { id: newId(ShelfLifeId), name: "Test Empty", date_type: "use_by" }))).toEqual({ code: "shelf_life_without_length" });
  const salt = await fixture.stock.createShelfLife(fixture.home, { id: newId(ShelfLifeId), name: "Test Salt", date_type: "none", sealed: { amount: 1, unit: "day" } });
  expect(salt).toMatchObject({ date_type: "none", sealed_days: null, sealed_unit: null });
});

test("C2b: an edit applies to every product that uses it, and checks the version that was read", async () => {
  const fixture = newFixture();
  const row = await cans(fixture);
  const beans = await makeProduct(fixture, "Test Beans");
  await pick(fixture, beans, row.id);
  fixture.advance(1000);
  const edit = { id: row.id, name: row.name ?? "", ...CANS, sealed: { amount: 1, unit: "year" as const }, expected_updated_at: row.updated_at };
  const edited = await fixture.stock.updateShelfLife(fixture.home, edit);
  expect((await added(fixture, beans))?.date).toBe(day("2027-03-01"));
  expect(await fixture.stock.updateShelfLife(fixture.home, edit)).toEqual(edited);
  expect(await refusal(() => fixture.stock.updateShelfLife(fixture.home, { ...edit, opened: { amount: 8, unit: "day" } }))).toMatchObject({ code: "shelf_life_edited_since_read" });
});

test("C2: a product's own values are its alone, are not listed, and go when it picks something else", async () => {
  const fixture = newFixture();
  const named = await cans(fixture);
  const beans = await makeProduct(fixture, "Test Beans");
  const own = await fixture.stock.setFoodShelfLife(fixture.home, { food_id: beans, expected_updated_at: null, pick: { kind: "own", values: CANS } });
  expect(own).toMatchObject({ pick: "own", shelf_life: { name: null, only_for: beans, sealed_days: 60 } });
  expect((await fixture.stock.listShelfLives(fixture.home)).map((row) => row.id)).toEqual([named.id]);
  await pick(fixture, beans, named.id);
  expect(await fixture.storage.transaction((tx) => tx.listShelfLives())).toHaveLength(1);
});

test("C2b: deleting one that products use needs what they use instead", async () => {
  const fixture = newFixture();
  for (const [index, replacement] of (["own", "ask", "shelf_life"] as const).entries()) {
    const row = await cans(fixture, `Test ${replacement}`, { opened: { amount: index + 13, unit: "day" } });
    const other = await cans(fixture, `Test other ${replacement}`, { opened: { amount: index + 43, unit: "day" } });
    const beans = await makeProduct(fixture, `Test Beans ${replacement}`);
    await pick(fixture, beans, row.id);
    expect(await refusal(() => fixture.stock.deleteShelfLife(fixture.home, { id: row.id }))).toEqual({ code: "shelf_life_in_use", shelf_life_id: row.id, products: 1 });
    await fixture.stock.deleteShelfLife(fixture.home, { id: row.id, replace: replacement === "shelf_life" ? { kind: replacement, shelf_life_id: other.id } : { kind: replacement } });
    await fixture.stock.deleteShelfLife(fixture.home, { id: row.id });
    const view = await fixture.stock.effectiveShelfLife(fixture.home, { food_id: beans });
    expect(view.pick).toBe(replacement);
    if (replacement === "own") {
      expect(view.shelf_life).toMatchObject({ opened_days: 13, only_for: beans });
    }
    if (replacement === "shelf_life") {
      expect(view.shelf_life?.id).toBe(other.id);
    }
  }
});

test("C2b: the list says which products use each, deleted ones left out", async () => {
  const fixture = newFixture();
  const row = await cans(fixture);
  const beans = await makeProduct(fixture, "Test Beans");
  const corn = await makeProduct(fixture, "Test Corn");
  await pick(fixture, beans, row.id);
  await pick(fixture, corn, row.id);
  fixture.catalog.archive(fixture.home, corn);
  expect((await fixture.stock.listShelfLives(fixture.home))[0]?.products).toEqual([beans]);
});

test("C2: a category has no shelf life, and picking needs stock:write", async () => {
  const fixture = newFixture();
  const pasta = makeCategory(fixture, "Test Pasta");
  const rice = await makeProduct(fixture, "Test Rice");
  const ask = { kind: "ask" as const, date_type: "use_by" as const };
  expect(await refusal(() => fixture.stock.setFoodShelfLife(fixture.home, { food_id: pasta, expected_updated_at: null, pick: ask }))).toEqual({ code: "not_a_product", food_id: pasta });
  const readOnly = { ...fixture.home, permissions: ["catalog:read", "stock:read"] } as const;
  expect(await refusal(() => fixture.stock.setFoodShelfLife(readOnly, { food_id: rice, expected_updated_at: null, pick: ask }))).toEqual({ code: "permission_denied", permission: "stock:write" });
});

test("E5a: a new dish gets Leftovers, use by with no length, made once; one with a pick keeps it", async () => {
  const fixture = newFixture();
  const soup = await makeProduct(fixture, "Test Soup");
  const stew = await makeProduct(fixture, "Test Stew");
  await fixture.stock.setLeftoversShelfLife(fixture.home, { food_id: soup });
  await fixture.stock.setLeftoversShelfLife(fixture.home, { food_id: stew });
  const [made, ...others] = await fixture.stock.listShelfLives(fixture.home);
  expect(others).toEqual([]);
  expect(made).toMatchObject({ name: "Leftovers", date_type: "use_by", sealed_days: null, products: [soup, stew] });
  expect(await refusal(() => added(fixture, soup))).toEqual({ code: "date_required", product_id: soup });

  // Renamed, it is still the one; deleted, the next dish makes a new one.
  const named = { id: made?.id ?? newId(ShelfLifeId), name: "Test Restjes", date_type: "use_by" as const, sealed: { amount: 3, unit: "day" as const } };
  await fixture.stock.updateShelfLife(fixture.home, { ...named, expected_updated_at: made?.updated_at ?? "" });
  const pie = await makeProduct(fixture, "Test Pie");
  await fixture.stock.setLeftoversShelfLife(fixture.home, { food_id: pie });
  expect((await fixture.stock.effectiveShelfLife(fixture.home, { food_id: pie })).shelf_life?.name).toBe("Test Restjes");
  await fixture.stock.setLeftoversShelfLife(fixture.home, { food_id: pie });
  await fixture.stock.deleteShelfLife(fixture.home, { id: named.id, replace: { kind: "ask" } });
  const dahl = await makeProduct(fixture, "Test Dahl");
  await fixture.stock.setLeftoversShelfLife(contextFor(undefined, undefined, "nl-NL"), { food_id: dahl });
  expect((await fixture.stock.effectiveShelfLife(fixture.home, { food_id: dahl })).shelf_life?.name).toBe("Restjes");
  // A dish that asks each time keeps that.
  await fixture.stock.setLeftoversShelfLife(fixture.home, { food_id: pie });
  expect((await fixture.stock.effectiveShelfLife(fixture.home, { food_id: pie })).pick).toBe("ask");
});

test("C2a: the shelf life most of some products picked, none on a tie, and own values and asking don't count", async () => {
  const fixture = newFixture();
  const canned = await cans(fixture);
  const fresh = await cans(fixture, "Test Fresh", { sealed: { amount: 10, unit: "day" } });
  const make = (name: string) => makeProduct(fixture, name);
  const [one, two, three, mine, asked] = [await make("Test A"), await make("Test B"), await make("Test C"), await make("Test D"), await make("Test E")];
  await pick(fixture, one, canned.id);
  await pick(fixture, two, canned.id);
  await pick(fixture, three, fresh.id);
  await fixture.stock.setFoodShelfLife(fixture.home, { food_id: mine, expected_updated_at: null, pick: { kind: "own", values: { date_type: "use_by", sealed: { amount: 1, unit: "day" } } } });
  await fixture.stock.setFoodShelfLife(fixture.home, { food_id: asked, expected_updated_at: null, pick: { kind: "ask", date_type: "use_by" } });
  const most = async (ids: (typeof one)[]) => (await fixture.stock.mostPickedShelfLife(fixture.home, { product_ids: ids })).picked;
  const found = await most([one, two, three, mine, asked]);
  expect([found?.shelf_life_id, found?.product_ids.toSorted()]).toEqual([canned.id, [one, two].toSorted()]);
  expect(await most([one, three, mine])).toBeNull();
  expect(await most([mine, asked])).toBeNull();
  expect(await most([])).toBeNull();
});
