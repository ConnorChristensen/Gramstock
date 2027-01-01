// A food's figures through the module's ports (B5, B5a): what counts as inside a category, densities and stock.
import { expect, test } from "bun:test";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";
import { FoodId, newId } from "@gramstock/shared/ids";
import { newFixture, refusal, turnOn } from "./support.ts";
import type { Fixture } from "./support.ts";

async function withEnergy(fixture: Fixture, name: string, energy: number, measure: "g" | "ml" = "g"): Promise<FoodId> {
  const food_id = fixture.world.food(name, { measure });
  await fixture.nutrition.setFoodValues(fixture.home, { food_id, values: [{ code: "energy_kcal", per_100: energy, source: "label" }], expected_updated_at: null });
  return food_id;
}

const range = (min: number, avg: number, max: number) => ({ status: "known" as const, range: { min, avg, max } });

test("a product's figures are its own values, and a dish's are not known yet", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const oats = await withEnergy(fixture, "Test oats", 370.5);
  expect(await nutrition.getFoodNutrition(home, { food_id: oats })).toMatchObject({ per: "g", basis: { kind: "product" }, values: { energy_kcal: range(370.5, 370.5, 370.5), protein: { status: "at_least", missing: [oats] } } });
  const dish = world.food("Test stew", { prepared: true });
  expect(await nutrition.getFoodNutrition(home, { food_id: dish })).toMatchObject({ basis: { kind: "recipe" }, values: { energy_kcal: { status: "at_least", missing: [dish] } } });
});

test("a category covers what is inside at any depth, each food once, without the archived, and follows the stock", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const chocolate = world.food("Test chocolate", { kind: "category" });
  const dark = world.food("Test dark", { kind: "category" });
  const first = await withEnergy(fixture, "Test bar 1", 510);
  const second = await withEnergy(fixture, "Test bar 2", 600);
  const old = await withEnergy(fixture, "Test bar 3", 900);
  world.archived.add(old);
  world.put(chocolate, dark, first, second, old);
  // Reached by two paths.
  world.put(dark, second);
  world.stocked.add(first);

  expect(await nutrition.getFoodNutrition(home, { food_id: chocolate })).toMatchObject({
    values: { energy_kcal: range(510, 510, 510) },
    basis: { kind: "category", listed: 2, in_stock: 1, used: [{ food_id: first }] },
    accuracy: { generic: [chocolate] },
  });
  world.stocked.add(second);
  expect(await nutrition.getFoodNutrition(home, { food_id: chocolate })).toMatchObject({ values: { energy_kcal: range(510, 555, 600) }, basis: { in_stock: 2 } });
});

test("g and ml are mixed through the density that applies, 1 g/ml ± 15 % where nothing sets one", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const spread = world.food("Test spread", { kind: "category" });
  const own = await withEnergy(fixture, "Test syrup", 100, "ml");
  const inherited = await withEnergy(fixture, "Test sauce", 160, "ml");
  const torn = await withEnergy(fixture, "Test oil", 800, "ml");
  const unset = await withEnergy(fixture, "Test juice", 40, "ml");
  world.put(spread, own, inherited, torn, unset);
  world.density.set(own, 800);
  world.inherited.set(inherited, { density: 800, from: newId(FoodId) });
  world.density.set(torn, "conflict");
  const { values, basis } = await nutrition.getFoodNutrition(home, { food_id: spread });
  // Torn and unset are guessed at 1 g/ml ± 15 %: 800 and 40 in the middle, 40 / 1.15 and 800 / 0.85 at the ends. The other two at 0.8: 125 and 200.
  expect(values.energy_kcal).toEqual(range(34.783, 291.25, 941.176));
  expect(basis.kind === "category" ? new Set(basis.assumed_density) : null).toEqual(new Set([torn, unset]));
});

test("B8a: a value stored per 100 g of a food in ml is a range until a density is set, and exact in a category of g", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const sauce = world.food("Test mayonnaise", { measure: "ml" });
  await nutrition.setFoodValues(home, { food_id: sauce, expected_updated_at: null, values: [{ code: "energy_kcal", per_100: 100, per_measure: "g", source: "open_food_facts" }] });
  expect((await nutrition.getFoodNutrition(home, { food_id: sauce })).values.energy_kcal).toEqual(range(85, 100, 115));
  const spread = world.food("Test spreads", { kind: "category" });
  world.put(spread, sauce);
  const inGrams = await nutrition.getFoodNutrition(home, { food_id: spread });
  expect(inGrams.values.energy_kcal).toEqual(range(100, 100, 100));
  expect(inGrams.basis.kind === "category" ? inGrams.basis.assumed_density : null).toEqual([]);
  world.density.set(sauce, 900);
  expect((await nutrition.getFoodNutrition(home, { food_id: sauce })).values.energy_kcal).toEqual(range(90, 90, 90));
});

test("without the stock module the range covers every product inside", async () => {
  const fixture = newFixture(createMemoryStorage(), { withStock: false });
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const category = world.food("Test chocolate", { kind: "category" });
  const first = await withEnergy(fixture, "Test bar 1", 510);
  world.put(category, first, await withEnergy(fixture, "Test bar 2", 600));
  world.stocked.add(first);
  expect(await nutrition.getFoodNutrition(home, { food_id: category })).toMatchObject({ values: { energy_kcal: range(510, 555, 600) }, basis: { in_stock: null, sources: { energy_kcal: "all" } } });
});

test("figures are refused to a person with nutrition off, and for a food that isn't there", async () => {
  const fixture = newFixture();
  const food_id = fixture.world.food("Test oats");
  expect(await refusal(() => fixture.nutrition.getFoodNutrition(fixture.home, { food_id }))).toEqual({ code: "nutrition_off" });
  await turnOn(fixture);
  const missing = newId(FoodId);
  expect(await refusal(() => fixture.nutrition.getFoodNutrition(fixture.home, { food_id: missing }))).toEqual({ code: "food_not_found", food_id: missing });
});

/** Test sprouts (43 kcal, 3.4 g protein by default) with a product that has nothing and one with its own energy. */
async function sprouts(fixture: Fixture) {
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const category = world.food("Test sprouts", { kind: "category" });
  const bare = world.food("Test sprouts 500 g");
  const labelled = await withEnergy(fixture, "Test sprouts 300 g", 50);
  world.put(category, bare, labelled);
  await setDefaults(fixture, category, { energy_kcal: 43, protein: 3.4 });
  return { nutrition, world, home, category, bare, labelled };
}

async function setDefaults(fixture: Fixture, food_id: FoodId, values: { energy_kcal?: number; protein?: number }): Promise<void> {
  const { updated_at } = await fixture.nutrition.getFoodValues(fixture.home, { food_id });
  const all = (["energy_kcal", "protein"] as const).flatMap((code) => (values[code] === undefined ? [] : [{ code, per_100: values[code], source: "manual" as const }]));
  await fixture.nutrition.setFoodValues(fixture.home, { food_id, values: all, expected_updated_at: updated_at });
}

test("B5b: a product uses its category's default for each nutrient it has none of, and the range counts it", async () => {
  const fixture = newFixture();
  const { nutrition, home, category, bare, labelled } = await sprouts(fixture);
  expect((await nutrition.getFoodNutrition(home, { food_id: bare })).values).toMatchObject({ energy_kcal: range(43, 43, 43), protein: range(3.4, 3.4, 3.4), fat: { status: "at_least", missing: [bare] } });
  expect((await nutrition.getFoodNutrition(home, { food_id: labelled })).values).toMatchObject({ energy_kcal: range(50, 50, 50), protein: range(3.4, 3.4, 3.4) });
  expect(await nutrition.getFoodNutrition(home, { food_id: category })).toMatchObject({ values: { energy_kcal: range(43, 46.5, 50) }, basis: { on_defaults: [bare], all_on_its_defaults: false } });
  // Not copied: a change of the default reaches the product.
  await setDefaults(fixture, category, { energy_kcal: 40 });
  expect((await nutrition.getFoodNutrition(home, { food_id: bare })).values).toMatchObject({ energy_kcal: range(40, 40, 40), protein: { status: "at_least" } });
});

test("B5b: a range never flows down, so a product stays unknown beside one with values", async () => {
  const fixture = newFixture();
  const { nutrition, world, home, category, bare } = await sprouts(fixture);
  await setDefaults(fixture, category, {});
  expect((await nutrition.getFoodNutrition(home, { food_id: bare })).values.energy_kcal).toMatchObject({ status: "at_least", missing: [bare] });
  expect(await nutrition.getFoodNutrition(home, { food_id: category })).toMatchObject({ values: { energy_kcal: range(50, 50, 50) }, basis: { left_out: [{ food_id: bare }, {}] } });
  expect(world.members.get(category)).toHaveLength(2);
});

test("B5b: the nearest category wins per nutrient, and a deleted one gives nothing but lets those above through", async () => {
  const fixture = newFixture();
  const { nutrition, world, home, category, bare } = await sprouts(fixture);
  const vegetables = world.food("Test vegetables", { kind: "category" });
  world.put(vegetables, category);
  await setDefaults(fixture, vegetables, { energy_kcal: 30, protein: 2 });
  await setDefaults(fixture, category, { energy_kcal: 43 });
  const energyAndProtein = async () => (await nutrition.getFoodNutrition(home, { food_id: bare })).values;
  expect(await energyAndProtein()).toMatchObject({ energy_kcal: range(43, 43, 43), protein: range(2, 2, 2) });
  // Everything in Test vegetables is on values, but not on the ones it gives itself.
  expect((await nutrition.getFoodNutrition(home, { food_id: vegetables })).basis).toMatchObject({ on_defaults: [bare], all_on_its_defaults: false });
  world.archive(category);
  expect(await energyAndProtein()).toMatchObject({ energy_kcal: range(30, 30, 30), protein: range(2, 2, 2) });
});

test("B5b: categories as near that disagree on one nutrient give none of their values", async () => {
  const fixture = newFixture();
  const { nutrition, world, home, category, bare } = await sprouts(fixture);
  const frozen = world.food("Test frozen", { kind: "category" });
  world.put(frozen, bare);
  await setDefaults(fixture, frozen, { energy_kcal: 43, protein: 3.4 });
  expect((await nutrition.getFoodNutrition(home, { food_id: bare })).values.protein).toEqual(range(3.4, 3.4, 3.4));
  await setDefaults(fixture, frozen, { energy_kcal: 60, protein: 3.4 });
  expect((await nutrition.getFoodNutrition(home, { food_id: bare })).values).toMatchObject({ energy_kcal: { status: "at_least" }, protein: { status: "at_least" } });
  const defaults = await nutrition.getFoodDefaults(home, { food_id: newId(FoodId), measure: "g", above: [{ category_id: category, distance: 1 }, { category_id: frozen, distance: 1 }] });
  expect(defaults).toMatchObject({ values: [], from: [], conflicts: [{ code: "energy_kcal" }] });
  expect(new Set(defaults.conflicts[0]?.category_ids)).toEqual(new Set([category, frozen]));
});

test("B5b: a food not saved yet is told its defaults, through the categories above its own, and none of the other measure", async () => {
  const fixture = newFixture();
  const { nutrition, world, home, category } = await sprouts(fixture);
  const inside = world.food("Test small sprouts", { kind: "category" });
  world.put(category, inside);
  const ask = (measure: "g" | "ml") => nutrition.getFoodDefaults(home, { food_id: newId(FoodId), measure, above: [{ category_id: inside, distance: 1 }, { category_id: newId(FoodId), distance: 1 }] });
  expect(await ask("g")).toMatchObject({ values: [{ code: "energy_kcal" }, { code: "protein" }], from: [category], other_measure: [] });
  expect(await ask("ml")).toEqual({ values: [], from: [], conflicts: [], other_measure: [category] });
});

test("B5a, B5b: a category with nothing inside counts with its own defaults, and products all on them say so", async () => {
  const fixture = newFixture();
  await turnOn(fixture);
  const { nutrition, world, home } = fixture;
  const category = world.food("Test sprouts", { kind: "category" });
  await setDefaults(fixture, category, { energy_kcal: 43 });
  expect(await nutrition.getFoodNutrition(home, { food_id: category })).toMatchObject({ values: { energy_kcal: range(43, 43, 43), protein: { status: "at_least" } }, basis: { listed: 0, sources: { energy_kcal: "default", protein: "none" }, all_on_its_defaults: false } });
  world.put(category, world.food("Test sprouts 500 g"), world.food("Test sprouts 300 g"));
  expect((await nutrition.getFoodNutrition(home, { food_id: category })).basis).toMatchObject({ sources: { energy_kcal: "all" }, all_on_its_defaults: true });
});

test("B5b, B11: a nutrient a category gives is no gap", async () => {
  const fixture = newFixture();
  const { nutrition, home, bare, labelled } = await sprouts(fixture);
  const { gaps } = await nutrition.listGaps(home);
  expect(gaps.map((gap) => gap.food_id)).toEqual([bare, labelled]);
  for (const gap of gaps) {
    expect(gap.missing).toHaveLength(6);
    expect(gap.missing).not.toContain("protein");
  }
});
