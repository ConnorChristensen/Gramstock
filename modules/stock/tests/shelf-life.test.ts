// Tests of the household's shelf-life settings per food (C1, C2, C5) and how they flow down the food tree
// (B6, C8): own value, nearest category, the household's pick when categories disagree, each setting alone.
import { expect, test } from "bun:test";
import { SetFoodShelfLifeInput } from "@gramstock/stock-contract/inputs";
import { FoodId, newId } from "@gramstock/shared/ids";
import { makeCategory, makeProduct, newFixture, refusal, setShelfLife } from "./support.ts";

test("C2, C5: a food's settings are stored as typed and read back", async () => {
  const fixture = newFixture();
  const milk = await makeProduct(fixture, "Test Milk 1 L", { measure: "ml", size: 1000, dateType: null });
  expect(await fixture.stock.getFoodShelfLife(fixture.home, { food_id: milk })).toBeNull();
  const saved = await fixture.stock.setFoodShelfLife(fixture.home, {
    food_id: milk,
    expected_updated_at: null,
    date_type: "use_by",
    sealed_days: 7,
    opened_days: 3,
    thawed_days: 1,
    usually_frozen: false,
  });
  expect(saved).toMatchObject({ date_type: "use_by", sealed_days: 7, opened_days: 3, frozen_days: null, thawed_days: 1, usually_frozen: false });
  expect(await fixture.stock.getFoodShelfLife(fixture.home, { food_id: milk })).toEqual(saved);
});

test("C1: the date type can be best before, use by or doesn't expire; anything else is refused", async () => {
  const fixture = newFixture();
  const salt = await makeProduct(fixture, "Test Salt");
  expect(SetFoodShelfLifeInput.safeParse({ food_id: salt, expected_updated_at: null, date_type: "sometimes" }).success).toBe(false);
  for (const type of ["best_before", "use_by", "none"]) {
    expect(SetFoodShelfLifeInput.safeParse({ food_id: salt, expected_updated_at: null, date_type: type }).success).toBe(true);
  }
  await setShelfLife(fixture, salt, { date_type: "none" });
  expect((await fixture.stock.getFoodShelfLife(fixture.home, { food_id: salt }))?.date_type).toBe("none");
});

test("C2: shelf-life days are whole numbers from 0 to 100 years", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  for (const [field, bad] of [["sealed_days", -1], ["opened_days", 1.5], ["frozen_days", 36_501], ["thawed_days", Number.NaN]] as const) {
    const error = await refusal(() => fixture.stock.setFoodShelfLife(fixture.home, { food_id: rice, expected_updated_at: null, [field]: bad }));
    expect(error).toMatchObject({ code: "invalid_input", field });
  }
  await setShelfLife(fixture, rice, { sealed_days: 0, opened_days: 36_500 });
});

test("rule 6.13: editing settings checks the version that was read; a retry of the same edit changes nothing", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice", { dateType: null });
  const first = await fixture.stock.setFoodShelfLife(fixture.home, { food_id: rice, expected_updated_at: null, sealed_days: 100 });

  // A second person who also read "no settings yet" is refused instead of overwriting.
  expect(await refusal(() => fixture.stock.setFoodShelfLife(fixture.home, { food_id: rice, expected_updated_at: null, sealed_days: 200 }))).toEqual({
    code: "shelf_life_changed_since_read",
    food_id: rice,
    current_updated_at: first.updated_at,
  });

  fixture.advance(1000);
  const second = await fixture.stock.setFoodShelfLife(fixture.home, { food_id: rice, expected_updated_at: first.updated_at, sealed_days: 200 });
  expect(second.sealed_days).toBe(200);
  expect(second.updated_at > first.updated_at).toBe(true);
  expect(second.created_at).toBe(first.created_at);

  // Sending the edit that already went through again returns it as it is, without a new version.
  fixture.advance(1000);
  const again = await fixture.stock.setFoodShelfLife(fixture.home, { food_id: rice, expected_updated_at: first.updated_at, sealed_days: 200 });
  expect(again).toEqual(second);
});

test("C5: clearing a food's settings makes it inherit again; clearing twice is fine", async () => {
  const fixture = newFixture();
  const pasta = makeCategory(fixture, "Test Pasta");
  const penne = await makeProduct(fixture, "Test Penne", { parents: [pasta] });
  await setShelfLife(fixture, pasta, { sealed_days: 365 });
  await setShelfLife(fixture, penne, { sealed_days: 30 });
  expect((await fixture.stock.effectiveShelfLife(fixture.home, { food_id: penne })).sealed_days).toMatchObject({ kind: "own", value: 30 });
  await fixture.stock.clearFoodShelfLife(fixture.home, { food_id: penne });
  await fixture.stock.clearFoodShelfLife(fixture.home, { food_id: penne });
  expect((await fixture.stock.effectiveShelfLife(fixture.home, { food_id: penne })).sealed_days).toMatchObject({ kind: "inherited", value: 365, from: pasta, distance: 1 });
});

test("B6, C8: the food's own value wins, then the nearest category, and each setting is resolved alone", async () => {
  const fixture = newFixture();
  const food = makeCategory(fixture, "Test Food");
  const dairy = makeCategory(fixture, "Test Dairy", [food]);
  const yogurt = await makeProduct(fixture, "Test Yogurt", { parents: [dairy], dateType: null });
  await setShelfLife(fixture, food, { date_type: "best_before", sealed_days: 10, opened_days: 4 });
  await setShelfLife(fixture, dairy, { sealed_days: 20 });
  await setShelfLife(fixture, yogurt, { thawed_days: 2 });

  const view = await fixture.stock.effectiveShelfLife(fixture.home, { food_id: yogurt });
  expect(view.food_id).toBe(yogurt);
  expect(view.sealed_days).toMatchObject({ kind: "inherited", value: 20, from: dairy, distance: 1 });
  expect(view.opened_days).toMatchObject({ kind: "inherited", value: 4, from: food, distance: 2 });
  expect(view.date_type).toMatchObject({ kind: "inherited", value: "best_before", from: food, distance: 2 });
  expect(view.thawed_days).toMatchObject({ kind: "own", value: 2 });
  expect(view.frozen_days).toEqual({ kind: "unset" });
  expect(view.usually_frozen).toEqual({ kind: "unset" });
});

test("B6: categories at the same distance that disagree leave the setting without a value until the household picks one", async () => {
  const fixture = newFixture();
  const chilled = makeCategory(fixture, "Test Chilled");
  const snacks = makeCategory(fixture, "Test Snacks");
  const dip = await makeProduct(fixture, "Test Dip", { parents: [chilled, snacks] });
  await setShelfLife(fixture, chilled, { sealed_days: 7, opened_days: 3 });
  await setShelfLife(fixture, snacks, { sealed_days: 90, opened_days: 3 });

  const conflicted = await fixture.stock.effectiveShelfLife(fixture.home, { food_id: dip });
  expect(conflicted.sealed_days.kind).toBe("conflict");
  expect(conflicted.sealed_days).toMatchObject({ distance: 1, stale_choice: null });
  // Where they agree there is no conflict.
  expect(conflicted.opened_days).toMatchObject({ kind: "inherited", value: 3 });

  fixture.catalog.choose(fixture.home, dip, "stock.shelf_life", snacks);
  const picked = await fixture.stock.effectiveShelfLife(fixture.home, { food_id: dip });
  expect(picked.sealed_days).toMatchObject({ kind: "chosen", value: 90, from: snacks });
});

test("settings of an archived food, a missing food or a food of another household are refused", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  fixture.catalog.archive(fixture.home, rice);
  expect(await refusal(() => fixture.stock.setFoodShelfLife(fixture.home, { food_id: rice, expected_updated_at: null, sealed_days: 1 }))).toEqual({ code: "food_archived", food_id: rice });
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.stock.setFoodShelfLife(fixture.home, { food_id: missing, expected_updated_at: null, sealed_days: 1 }))).toEqual({ code: "food_not_found", food_id: missing });
  expect(await refusal(() => fixture.stock.effectiveShelfLife(fixture.other, { food_id: rice }))).toEqual({ code: "food_not_found", food_id: rice });
});

test("A6: another household sees none of a household's settings", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  await setShelfLife(fixture, rice, { sealed_days: 100 });
  const theirs = fixture.catalog.addProduct(fixture.other, "Test Their Rice");
  expect(await fixture.stock.getFoodShelfLife(fixture.other, { food_id: theirs })).toBeNull();
  expect(await refusal(() => fixture.stock.getFoodShelfLife(fixture.other, { food_id: rice }))).toEqual({ code: "food_not_found", food_id: rice });
});

test("settings need stock:write to change and stock:read to read; the catalog's permission is reported as it is", async () => {
  const fixture = newFixture();
  const rice = await makeProduct(fixture, "Test Rice");
  const readOnly = { ...fixture.home, permissions: ["catalog:read", "stock:read"] } as const;
  expect(await refusal(() => fixture.stock.setFoodShelfLife(readOnly, { food_id: rice, expected_updated_at: null, sealed_days: 1 }))).toEqual({
    code: "permission_denied",
    permission: "stock:write",
  });
  const noStock = { ...fixture.home, permissions: ["catalog:read"] } as const;
  expect(await refusal(() => fixture.stock.getFoodShelfLife(noStock, { food_id: rice }))).toEqual({ code: "permission_denied", permission: "stock:read" });
  const noCatalog = { ...fixture.home, permissions: ["stock:read", "stock:write"] } as const;
  expect(await refusal(() => fixture.stock.getFoodShelfLife(noCatalog, { food_id: rice }))).toEqual({ code: "permission_denied", permission: "catalog:read" });
});
