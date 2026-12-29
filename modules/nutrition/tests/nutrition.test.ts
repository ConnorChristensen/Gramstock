// The module's rules: who sees figures (A4), what a food's values accept (B3), versions and events.
import { NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import { expect, test } from "bun:test";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";
import { newId, FoodId } from "@gramstock/shared/ids";
import { contextFor, newFixture, refusal, turnOn } from "./support.ts";

const label = (code: "energy_kcal" | "protein" | "salt", per_100: number) => ({ code, per_100, source: "label" as const });

test("nutrition is off until turned on, and then the settings say so", async () => {
  const fixture = newFixture();
  const { nutrition, home } = fixture;
  expect(await nutrition.getSettings(home)).toEqual({ tracking: false, energy_unit: "kcal", energy_unit_is_default: true, updated_at: null });
  expect(await nutrition.listTracking(home)).toEqual({ person_ids: [] });
  await turnOn(fixture);
  expect(await nutrition.getSettings(home)).toMatchObject({ tracking: true });
  expect(await nutrition.listTracking(home)).toEqual({ person_ids: [home.person] });
});

test("the usual energy unit is kJ in Australia and New Zealand, and a choice wins over it", async () => {
  const { nutrition, world, home, advance } = newFixture();
  world.country = "NZ";
  expect(await nutrition.getSettings(home)).toMatchObject({ energy_unit: "kJ", energy_unit_is_default: true });
  const chosen = await nutrition.updateSettings(home, { energy_unit: "kcal", expected_updated_at: null });
  expect(chosen).toMatchObject({ tracking: false, energy_unit: "kcal", energy_unit_is_default: false });
  advance(1000);
  expect(await nutrition.updateSettings(home, { energy_unit: null, expected_updated_at: chosen.updated_at })).toMatchObject({ energy_unit: "kJ", energy_unit_is_default: true });
});

test("a stale change to the settings is refused, and a repeat of one that went through is not", async () => {
  const { nutrition, home, advance } = newFixture();
  const on = await nutrition.updateSettings(home, { tracking: true, expected_updated_at: null });
  expect(await nutrition.updateSettings(home, { tracking: true, expected_updated_at: null })).toEqual(on);
  advance(1000);
  expect(await refusal(() => nutrition.updateSettings(home, { tracking: false, expected_updated_at: null }))).toEqual({ code: "changed_since_read", current_updated_at: on.updated_at });
});

test("off and on again starts a new stretch", async () => {
  const storage = createMemoryStorage();
  const fixture = newFixture(storage);
  const { nutrition, home, advance } = fixture;
  const since = () => storage.transaction(async (tx) => (await tx.getPersonSettings(home.person))?.tracking_since);
  await turnOn(fixture);
  expect(String(await since())).toBe("2026-03-04");
  const { updated_at } = await nutrition.getSettings(home);
  advance(86_400_000);
  const off = await nutrition.updateSettings(home, { tracking: false, expected_updated_at: updated_at });
  expect(await since()).toBeNull();
  await nutrition.updateSettings(home, { tracking: true, expected_updated_at: off.updated_at });
  expect(String(await since())).toBe("2026-03-05");
});

test("a person with nutrition off reads and saves no values", async () => {
  const { nutrition, world, home } = newFixture();
  const food_id = world.food("Test oats");
  expect(await refusal(() => nutrition.getFoodValues(home, { food_id }))).toEqual({ code: "nutrition_off" });
  expect(await refusal(() => nutrition.setFoodValues(home, { food_id, values: [label("protein", 5)], expected_updated_at: null }))).toEqual({ code: "nutrition_off" });
});

test("values are kept in the nutrients' order, 0 apart from unknown, and replaced as a whole", async () => {
  const fixture = newFixture();
  const { nutrition, world, home, advance } = fixture;
  await turnOn(fixture);
  const food_id = world.food("Test oats");
  expect(await nutrition.getFoodValues(home, { food_id })).toEqual({ food_id, values: [], updated_at: null });

  const saved = await nutrition.setFoodValues(home, { food_id, values: [label("salt", 0), label("energy_kcal", 370.5)], expected_updated_at: null });
  expect(saved.values.map((value) => [value.code, Number(value.per_100)])).toEqual([["energy_kcal", 370_500], ["salt", 0]]);
  expect(await nutrition.getFoodValues(home, { food_id })).toEqual(saved);

  advance(1000);
  const next = await nutrition.setFoodValues(home, { food_id, values: [label("protein", 13)], expected_updated_at: saved.updated_at });
  expect(next.values.map((value) => value.code)).toEqual(["protein"]);

  const cleared = await nutrition.setFoodValues(home, { food_id, values: [], expected_updated_at: next.updated_at });
  expect(cleared.values).toEqual([]);
  expect(cleared.updated_at).not.toBeNull();
});

test("a repeated save changes and publishes nothing, and a stale one is refused", async () => {
  const fixture = newFixture();
  const { nutrition, world, home, advance } = fixture;
  await turnOn(fixture);
  const food_id = world.food("Test oats");
  const input = { food_id, values: [label("protein", 13)], expected_updated_at: null };
  const saved = await nutrition.setFoodValues(home, input);
  advance(1000);
  expect(await nutrition.setFoodValues(home, input)).toEqual(saved);
  expect((await nutrition.listEvents(home, {})).map((event) => [event.type, event.subject])).toEqual([
    ["nutrition.settings.changed", home.person],
    ["nutrition.food_values.changed", food_id],
  ]);
  expect(await refusal(() => nutrition.setFoodValues(home, { ...input, values: [label("protein", 14)] }))).toEqual({ code: "changed_since_read", current_updated_at: saved.updated_at });
});

test("what no food can hold, or the form can't keep, is refused", async () => {
  const fixture = newFixture();
  const { nutrition, world, home } = fixture;
  await turnOn(fixture);
  const save = (food_id: FoodId, ...values: ReturnType<typeof label>[]) => () => nutrition.setFoodValues(home, { food_id, values, expected_updated_at: null });
  const oats = world.food("Test oats");
  expect(await refusal(save(oats, label("protein", 100.5)))).toEqual({ code: "value_too_large", nutrient: "protein", max: 100 });
  expect(await refusal(save(oats, label("energy_kcal", 901)))).toEqual({ code: "value_too_large", nutrient: "energy_kcal", max: 900 });
  expect(await refusal(save(oats, label("protein", -1)))).toMatchObject({ code: "invalid_input", reason: "negative_amount" });
  expect(await refusal(save(oats, label("protein", 0.0001)))).toMatchObject({ code: "invalid_input", reason: "too_many_decimals" });
  expect(await refusal(save(oats, label("protein", 1), label("protein", 2)))).toMatchObject({ code: "invalid_input", reason: "repeated_nutrient" });
  // A millilitre can weigh more than a gram, so 100 ml can hold more.
  await save(world.food("Test syrup", { measure: "ml" }), label("protein", 101))();

  const dish = world.food("Test stew", { prepared: true });
  expect(await refusal(save(dish, label("protein", 1)))).toEqual({ code: "food_is_dish", food_id: dish });
  const category = world.food("Test grains", { kind: "category" });
  expect(await refusal(save(category, label("protein", 1)))).toMatchObject({ code: "invalid_input", reason: "category" });
  const missing = newId(FoodId);
  expect(await refusal(save(missing, label("protein", 1)))).toEqual({ code: "food_not_found", food_id: missing });
});

test("reads and writes need their permissions, and only a member of the household has settings", async () => {
  const { nutrition } = newFixture();
  const none = contextFor({ permissions: [] });
  expect(await refusal(() => nutrition.getSettings(none))).toEqual({ code: "permission_denied", permission: "nutrition:read" });
  expect(await refusal(() => nutrition.updateSettings(none, { tracking: true, expected_updated_at: null }))).toEqual({ code: "permission_denied", permission: "nutrition:write" });
  const stranger = contextFor();
  expect(await refusal(() => nutrition.updateSettings(stranger, { tracking: true, expected_updated_at: null }))).toEqual({ code: "person_not_found", person_id: stranger.person });
});

test("events older than 30 days are deleted", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  expect(await fixture.nutrition.pruneEvents()).toBe(0);
  fixture.advance(31 * 86_400_000);
  expect(await fixture.nutrition.pruneEvents()).toBe(1);
});

test("B11: the gaps are the products that lack a value, without categories, dishes or archived foods", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const { world, nutrition, home } = fixture;
  const oats = world.food("Test oats");
  const water = world.food("Test water", { measure: "ml" });
  world.food("Test category", { kind: "category" });
  world.food("Test dish", { prepared: true });
  world.archived.add(world.food("Test archived"));
  const all = NUTRIENTS.map((nutrient) => nutrient.code);
  await nutrition.setFoodValues(home, { food_id: water, values: all.map((code) => ({ code, per_100: 0, source: "label" })), expected_updated_at: null });
  await nutrition.setFoodValues(home, { food_id: oats, values: all.filter((code) => code !== "protein").map((code) => ({ code, per_100: 1, source: "label" })), expected_updated_at: null });
  expect(await nutrition.listGaps(home)).toEqual({ gaps: [{ food_id: oats, missing: ["protein"] }], unconfirmed: [] });
});

test("B11: the gaps are refused to a person with nutrition off", async () => {
  const fixture = newFixture();
  expect(await refusal(() => fixture.nutrition.listGaps(fixture.home))).toEqual({ code: "nutrition_off" });
});
