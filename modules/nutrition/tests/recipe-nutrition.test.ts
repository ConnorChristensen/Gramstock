// A recipe's and a template's figures through the module's ports (E1a, E3, E4, E5, E6, E12).
import { expect, test } from "bun:test";
import { createMemoryStorage } from "@gramstock/nutrition-memory/memory-storage";
import { FoodId, newId, RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { newFixture, refusal, turnOn } from "./support.ts";
import type { Fixture } from "./support.ts";

async function food(fixture: Fixture, name: string, values: Partial<Record<NutrientCode, number>>): Promise<FoodId> {
  const food_id = fixture.world.food(name);
  const codes: readonly NutrientCode[] = ["energy_kcal", "protein", "fibre"];
  const given = codes.flatMap((code) => (values[code] === undefined ? [] : [{ code, per_100: values[code], source: "label" as const }]));
  await fixture.nutrition.setFoodValues(fixture.home, { food_id, values: given, expected_updated_at: null });
  return food_id;
}

const range = (min: number, avg = min, max = avg) => ({ status: "known" as const, range: { min, avg, max } });

async function started(options: { withStock?: boolean } = {}): Promise<Fixture> {
  const fixture = newFixture(createMemoryStorage(), options);
  await turnOn(fixture);
  return fixture;
}

test("a category ingredient makes the recipe a range, and says what it adds (E1a)", async () => {
  const fixture = await started();
  const { nutrition, world, home } = fixture;
  const oats = await food(fixture, "Test oats", { energy_kcal: 350, fibre: 10 });
  const chocolate = world.food("Test chocolate", { kind: "category" });
  const first = await food(fixture, "Test bar 1", { energy_kcal: 500, fibre: 3 });
  const second = await food(fixture, "Test bar 2", { energy_kcal: 600, fibre: 3 });
  world.put(chocolate, first, second);
  world.stocked.add(first).add(second);
  // Optional ingredients count (E4).
  const { id } = world.recipe("Test mix", [[oats, 200], [chocolate, 100, { optional: true }]], { finished: 400 });

  expect(await nutrition.getRecipeNutrition(home, { recipe_id: id })).toMatchObject({
    values: { energy_kcal: range(300, 312.5, 325), fibre: range(5.75), protein: { status: "at_least" } },
    accuracy: { weight_estimated: false, generic: [chocolate] },
    problem: null,
    ranges: [{ food_id: chocolate, energy: range(500, 550, 600), source: "in_stock", products: 2, adds: { energy_kcal: 25, fibre: 0 } }],
  });
});

test("sub-recipes are followed to any depth, one used twice too, and a missing value is named where it is (E5, E6)", async () => {
  const fixture = await started();
  const { nutrition, world, home } = fixture;
  const flour = await food(fixture, "Test flour", { energy_kcal: 300 });
  const pesto = await food(fixture, "Test pesto", {});
  const stockBase = world.recipe("Test base", [[flour, 100], [pesto, 100]]);
  const sauce = world.recipe("Test sauce", [[stockBase.dish, 100], [flour, 100]]);
  const { id } = world.recipe("Test lasagne", [[sauce.dish, 100], [stockBase.dish, 100]]);

  const answer = await nutrition.getRecipeNutrition(home, { recipe_id: id });
  // The base is 150 kcal per 100 g and the sauce 225, both of them "at least".
  expect(answer.values.energy_kcal).toEqual({ status: "at_least", range: { min: 187.5, avg: 187.5, max: 187.5 }, could_add: 337.5, missing: [pesto] });
  expect(answer.values.protein).toMatchObject({ status: "at_least", range: { min: 0, max: 0 }, missing: [flour, pesto] });
  expect(answer.accuracy.weight_estimated).toBe(true);
  // Each food without a value, followed through every level, the one that could add the most first.
  expect(answer.missing_values).toMatchObject([
    { food_id: pesto, could_add: { energy_kcal: 337.5, protein: 37.5 } },
    { food_id: flour, could_add: { energy_kcal: 0, protein: 62.5 } },
  ]);
});

test("a recipe that can't be calculated says why (E5, E6, E9a)", async () => {
  const fixture = await started();
  const { nutrition, world, home } = fixture;
  const oats = await food(fixture, "Test oats", { energy_kcal: 350 });
  const looped = world.recipe("Test loop", [[oats, 100]], { loop: [oats] });
  expect(await nutrition.getRecipeNutrition(home, { recipe_id: looped.id })).toMatchObject({ problem: { code: "loop", food_ids: [oats] }, values: { energy_kcal: { status: "unknown", missing: [looped.dish] } } });
  const empty = world.recipe("Test nothing", []);
  expect(await nutrition.getRecipeNutrition(home, { recipe_id: empty.id })).toMatchObject({ problem: { code: "no_ingredients" } });
  const pasted = world.recipe("Test paste", [[oats, 0]], { unconverted: true });
  expect(await nutrition.getRecipeNutrition(home, { recipe_id: pasted.id })).toMatchObject({ problem: { code: "unconverted", lines: [{ food_id: oats, text: "2 cups of test" }] } });
  // Inside another recipe its dish is a food with no values.
  const outer = world.recipe("Test outer", [[oats, 100], [pasted.dish, 100]]);
  expect((await nutrition.getRecipeNutrition(home, { recipe_id: outer.id })).values.energy_kcal).toEqual({ status: "at_least", range: { min: 175, avg: 175, max: 175 }, could_add: 450, missing: [pasted.dish] });
  const missing = newId(RecipeId);
  expect(await refusal(() => nutrition.getRecipeNutrition(home, { recipe_id: missing }))).toEqual({ code: "recipe_not_found", recipe_id: missing });
});

test("a dish inside a category has its recipe's values, and a recipe using that category doesn't recurse for ever (E5a)", async () => {
  const fixture = await started();
  const { nutrition, world, home } = fixture;
  const tomato = await food(fixture, "Test tomato", { energy_kcal: 20 });
  const jar = await food(fixture, "Test jar", { energy_kcal: 80 });
  const sauces = world.food("Test sauces", { kind: "category" });
  const homemade = world.recipe("Test sauce", [[tomato, 100]]);
  world.put(sauces, jar, homemade.dish);
  expect(await nutrition.getFoodNutrition(home, { food_id: sauces })).toMatchObject({ values: { energy_kcal: range(20, 50, 80) } });
  expect(await nutrition.getFoodNutrition(home, { food_id: homemade.dish })).toMatchObject({ basis: { kind: "recipe" }, values: { energy_kcal: range(20) } });

  // Recipes says such a loop itself; this one stands for a change made while the figures are read.
  const self = world.food("Test self", { prepared: true });
  world.recipe("Test self", [[sauces, 100]], { dish: self });
  world.put(sauces, self);
  expect((await nutrition.getFoodNutrition(home, { food_id: self })).values.energy_kcal.status).toBe("known");
});

test("a long recipe asks for its foods once a level", async () => {
  const fixture = await started();
  const { nutrition, world, home } = fixture;
  const flour = await food(fixture, "Test flour", { energy_kcal: 300 });
  const sub = world.recipe("Test base", [[flour, 100]]);
  const many = await Promise.all(Array.from({ length: 59 }, (_unused, index) => food(fixture, `Test food ${String(index)}`, { energy_kcal: 100 })));
  const { id } = world.recipe("Test long", [...many.map((each) => [each, 10] as const), [sub.dish, 10]]);
  let calls = 0;
  const { getFoods } = world.catalog;
  world.catalog.getFoods = (context, input) => {
    calls += 1;
    return getFoods(context, input);
  };
  await nutrition.getRecipeNutrition(home, { recipe_id: id });
  expect(calls).toBe(2);
});

test("a template's bowl ranges over the foods in the house, all of them when none is, and leaves an optional part out (E12)", async () => {
  const fixture = await started();
  const { nutrition, world, home } = fixture;
  const tofu = await food(fixture, "Test tofu", { energy_kcal: 120 });
  const mince = await food(fixture, "Test mince", { energy_kcal: 250 });
  const egg = await food(fixture, "Test egg", { energy_kcal: 140 });
  const template_id = world.template([
    { pick: 1, amount: 100, foods: [tofu, mince] },
    { pick: 1, amount: 100, foods: [egg], optional: true },
  ]);
  expect(await nutrition.getTemplateNutrition(home, { template_id })).toMatchObject({ values: { energy_kcal: range(120, 185, 250) }, stock_known: true, ranges: [{ food_id: tofu, in_stock: false, products: 2, adds: { energy_kcal: 130 } }] });
  world.stocked.add(mince).add(egg);
  expect(await nutrition.getTemplateNutrition(home, { template_id, times: 2 })).toMatchObject({ values: { energy_kcal: range(780) }, ranges: [] });
  const missing = newId(RecipeTemplateId);
  expect(await refusal(() => nutrition.getTemplateNutrition(home, { template_id: missing }))).toEqual({ code: "template_not_found", template_id: missing });
});

test("without stock every food a template may use counts", async () => {
  const fixture = await started({ withStock: false });
  const tofu = await food(fixture, "Test tofu", { energy_kcal: 120 });
  const mince = await food(fixture, "Test mince", { energy_kcal: 250 });
  const template_id = fixture.world.template([{ pick: 2, amount: 50, foods: [tofu, mince], name: "Test pair", optional: true }]);
  expect(await fixture.nutrition.getTemplateNutrition(fixture.home, { template_id })).toMatchObject({ values: { energy_kcal: range(185) }, stock_known: false });
});

test("figures are refused to a person with nutrition off", async () => {
  const fixture = newFixture();
  const { id } = fixture.world.recipe("Test nothing", []);
  expect(await refusal(() => fixture.nutrition.getRecipeNutrition(fixture.home, { recipe_id: id }))).toEqual({ code: "nutrition_off" });
});
