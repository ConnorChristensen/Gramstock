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
  expect(await nutrition.getFoodNutrition(home, { food_id: oats })).toMatchObject({ per: "g", basis: { kind: "product" }, values: { energy_kcal: range(370.5, 370.5, 370.5), protein: { status: "unknown", missing: [oats] } } });
  const dish = world.food("Test stew", { prepared: true });
  expect(await nutrition.getFoodNutrition(home, { food_id: dish })).toMatchObject({ basis: { kind: "recipe" }, values: { energy_kcal: { status: "unknown", missing: [dish] } } });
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
