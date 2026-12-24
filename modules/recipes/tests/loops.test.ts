// E5: a recipe can't use itself, at any depth, through recipes or categories; a later category change that makes
// a loop is named by every recipe in it.
import { expect, test } from "bun:test";
import type { RecipeView } from "@gramstock/recipes-contract/inputs";
import { RecipeIngredientId, newId } from "@gramstock/shared/ids";
import type { FoodId } from "@gramstock/shared/ids";
import { inputOf, make, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

/** The recipe's save with one more ingredient. */
async function use(fixture: Fixture, view: RecipeView, food: FoodId) {
  const input = inputOf(await fixture.recipes.getRecipe(fixture.home, { id: view.recipe.id }));
  const step = input.steps[0];
  if (step === undefined) {
    throw new Error("a recipe has a step");
  }
  return fixture.recipes.updateRecipe(fixture.home, { ...input, ingredients: [...input.ingredients, { id: newId(RecipeIngredientId), step_id: step.id, food_id: food, amount: 10 }] });
}

const link = (view: RecipeView, food: FoodId) => ({ recipe_id: view.recipe.id, food_id: food });

test("a recipe can't use its own dish", async () => {
  const fixture = newFixture();
  const sauce = await make(fixture, "Test Sauce");
  const dish = sauce.recipe.output_food_id;
  expect(await refusal(() => use(fixture, sauce, dish))).toEqual({ code: "recipe_loop", path: [link(sauce, dish)] });
});

test("recipes nest to any depth, and the loop that would close them is refused with its path", async () => {
  const fixture = newFixture();
  const stock = await make(fixture, "Test Stock");
  const sauce = await make(fixture, "Test Sauce", [[stock.recipe.output_food_id, 100]]);
  const filling = await make(fixture, "Test Filling", [[sauce.recipe.output_food_id, 100]]);
  const lasagne = await make(fixture, "Test Lasagne", [[filling.recipe.output_food_id, 100]]);
  expect(lasagne.loop).toBeNull();
  const saved = fixture.catalog.saved;
  expect(await refusal(() => use(fixture, stock, lasagne.recipe.output_food_id))).toEqual({
    code: "recipe_loop",
    path: [
      link(stock, lasagne.recipe.output_food_id),
      link(lasagne, filling.recipe.output_food_id),
      link(filling, sauce.recipe.output_food_id),
      link(sauce, stock.recipe.output_food_id),
    ],
  });
  expect(fixture.catalog.saved).toBe(saved);
});

test("a category holding the recipe's own output, or that of a recipe using it, is refused", async () => {
  const fixture = newFixture();
  const sauce = await make(fixture, "Test Sauce");
  const sauces = fixture.catalog.category("Test Sauces", [sauce.recipe.output_food_id]);
  const outer = fixture.catalog.category("Test Condiments", [sauces]);
  expect(await refusal(() => use(fixture, sauce, outer))).toEqual({ code: "recipe_loop", path: [link(sauce, outer)] });

  const stock = await make(fixture, "Test Stock");
  await use(fixture, sauce, stock.recipe.output_food_id);
  expect(await refusal(() => use(fixture, stock, sauces))).toEqual({ code: "recipe_loop", path: [link(stock, sauces), link(sauce, stock.recipe.output_food_id)] });
});

test("a loop made by a later category change is named on every recipe in it or above it, and goes when fixed", async () => {
  const fixture = newFixture();
  const jarred = fixture.catalog.product("Test Jarred Sauce");
  const pastaSauces = fixture.catalog.category("Test Pasta Sauces", [jarred]);
  const sauce = await make(fixture, "Test Tomato Sauce", [[pastaSauces, 100]]);
  const dinner = await make(fixture, "Test Dinner", [[sauce.recipe.output_food_id, 100]]);
  fixture.catalog.link(pastaSauces, sauce.recipe.output_food_id);

  const path = [link(sauce, pastaSauces)];
  expect((await fixture.recipes.getRecipe(fixture.home, { id: sauce.recipe.id })).loop).toEqual(path);
  expect((await fixture.recipes.getRecipe(fixture.home, { id: dinner.recipe.id })).loop).toEqual(path);
  expect((await fixture.recipes.listRecipes(fixture.home)).map((row) => row.loop)).toEqual([path, path]);
  expect(await refusal(() => fixture.recipes.scaleRecipe(fixture.home, { id: dinner.recipe.id, target_g: 100 }))).toEqual({ code: "recipe_loop", path });

  fixture.catalog.unlink(pastaSauces, sauce.recipe.output_food_id);
  expect((await fixture.recipes.getRecipe(fixture.home, { id: dinner.recipe.id })).loop).toBeNull();
});

test("a deleted recipe is in no loop", async () => {
  const fixture = newFixture();
  const sauces = fixture.catalog.category("Test Sauces");
  const sauce = await make(fixture, "Test Sauce", [[sauces, 100]]);
  const other = await make(fixture, "Test Other", [[sauce.recipe.output_food_id, 100]]);
  fixture.catalog.link(sauces, other.recipe.output_food_id);
  expect((await fixture.recipes.getRecipe(fixture.home, { id: sauce.recipe.id })).loop).not.toBeNull();
  await fixture.recipes.archiveRecipe(fixture.home, { id: other.recipe.id });
  expect((await fixture.recipes.getRecipe(fixture.home, { id: sauce.recipe.id })).loop).toBeNull();
});
