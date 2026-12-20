// Tests of the household's picks for inherited settings (B6, ERD section 7), and of the catalog's part
// of the rule end to end: catalog gives `ancestors` and the picks, shared/ decides which value applies.
import { expect, test } from "bun:test";
import { SettingKey } from "@gramstock/catalog-contract/records";
import { FoodId, newId } from "@gramstock/shared/ids";
import { resolveInherited } from "@gramstock/shared/inheritance";
import { makeCategory, makeProduct, newFixture, refusal } from "./support.ts";

const SHELF_LIFE = SettingKey.parse("stock.shelf_life");

test("B6: with two categories at the same distance disagreeing, the household's pick decides", async () => {
  const fixture = newFixture();
  const cheeses = await makeCategory(fixture, "Test Cheeses");
  const snacks = await makeCategory(fixture, "Test Snacks");
  const brie = await makeProduct(fixture, "Test Brie", [cheeses, snacks]);
  // A module's own values, here a shelf life in days set on the two categories.
  const values = new Map([
    [cheeses, 14],
    [snacks, 90],
  ]);
  const ancestors = await fixture.catalog.ancestors(fixture.home, { id: brie });

  const before = resolveInherited({ food: brie, ancestors, values, choice: undefined });
  expect(before.kind).toBe("conflict");

  await fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: snacks });
  const [choice] = await fixture.catalog.inheritanceChoices(fixture.home, { id: brie });
  const after = resolveInherited({ food: brie, ancestors, values, choice: choice?.winning_category_id });
  expect(after).toEqual({ kind: "chosen", value: 90, from: snacks, distance: 1 });
});

test("B6: a nearer category wins without a pick, a food's own value wins over both", async () => {
  const fixture = newFixture();
  const food = await makeCategory(fixture, "Test Food");
  const cheeses = await makeCategory(fixture, "Test Cheeses", [food]);
  const brie = await makeProduct(fixture, "Test Brie", [cheeses]);
  const ancestors = await fixture.catalog.ancestors(fixture.home, { id: brie });
  expect(resolveInherited({ food: brie, ancestors, values: new Map([[food, 365], [cheeses, 14]]) })).toEqual({
    kind: "inherited",
    value: 14,
    from: cheeses,
    distance: 1,
  });
  expect(resolveInherited({ food: brie, ancestors, values: new Map([[food, 365], [cheeses, 14], [brie, 7]]) })).toEqual({ kind: "own", value: 7 });
});

test("B6: removing a membership changes the ancestors, and a pick for a category no longer above the food is reported stale", async () => {
  const fixture = newFixture();
  const cheeses = await makeCategory(fixture, "Test Cheeses");
  const snacks = await makeCategory(fixture, "Test Snacks");
  const other = await makeCategory(fixture, "Test Other");
  const brie = await makeProduct(fixture, "Test Brie", [cheeses, snacks, other]);
  await fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: snacks });
  await fixture.catalog.removeMembership(fixture.home, { category_id: snacks, member_id: brie });
  const ancestors = await fixture.catalog.ancestors(fixture.home, { id: brie });
  const result = resolveInherited({
    food: brie,
    ancestors,
    values: new Map([[cheeses, 14], [other, 30]]),
    choice: snacks,
  });
  expect(result).toMatchObject({ kind: "conflict", staleChoice: snacks });
});

test("a pick must be a category above the food", async () => {
  const fixture = newFixture();
  const cheeses = await makeCategory(fixture, "Test Cheeses");
  const stranger = await makeCategory(fixture, "Test Stranger");
  const brie = await makeProduct(fixture, "Test Brie", [cheeses]);
  expect(await refusal(() => fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: stranger }))).toEqual({
    code: "not_an_ancestor",
    food_id: brie,
    category_id: stranger,
    setting_key: SHELF_LIFE,
  });
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.catalog.chooseInheritance(fixture.home, { food_id: missing, setting_key: SHELF_LIFE, winning_category_id: cheeses }))).toEqual({
    code: "food_not_found",
    food_id: missing,
  });
});

test("a setting key must be namespaced by module", async () => {
  const fixture = newFixture();
  const cheeses = await makeCategory(fixture, "Test Cheeses");
  const brie = await makeProduct(fixture, "Test Brie", [cheeses]);
  expect(
    await refusal(() => fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: "shelf_life", winning_category_id: cheeses })),
  ).toMatchObject({ code: "invalid_input", field: "setting_key" });
});

test("choosing again replaces the pick, choosing the same one changes nothing, clearing removes it", async () => {
  const fixture = newFixture();
  const cheeses = await makeCategory(fixture, "Test Cheeses");
  const snacks = await makeCategory(fixture, "Test Snacks");
  const brie = await makeProduct(fixture, "Test Brie", [cheeses, snacks]);
  const first = await fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: cheeses });
  fixture.advance(5000);
  expect(await fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: cheeses })).toEqual(first);
  const replaced = await fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: snacks });
  expect(replaced.winning_category_id).toBe(snacks);
  expect(replaced.created_at).toBe(first.created_at);
  expect(await fixture.catalog.inheritanceChoices(fixture.home, { id: brie })).toHaveLength(1);
  await fixture.catalog.clearInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE });
  await fixture.catalog.clearInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE });
  expect(await fixture.catalog.inheritanceChoices(fixture.home, { id: brie })).toEqual([]);
});

test("another household sees none of the household's picks", async () => {
  const fixture = newFixture();
  const cheeses = await makeCategory(fixture, "Test Cheeses");
  const brie = await makeProduct(fixture, "Test Brie", [cheeses]);
  await fixture.catalog.chooseInheritance(fixture.home, { food_id: brie, setting_key: SHELF_LIFE, winning_category_id: cheeses });
  expect(await refusal(() => fixture.catalog.inheritanceChoices(fixture.other, { id: brie }))).toEqual({ code: "food_not_found", food_id: brie });
});
