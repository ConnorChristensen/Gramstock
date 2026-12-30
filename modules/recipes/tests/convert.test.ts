// E9c: finishing the Convert page saves every line's food and amount, which converts a pasted recipe and verifies an AI one.
import { expect, test } from "bun:test";
import { FoodId, newId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { inputOf, newFixture, refusal } from "./support.ts";

async function imported(fixture: ReturnType<typeof newFixture>) {
  const flour = fixture.catalog.product("Test flour");
  const step = newId(RecipeStepId);
  return fixture.recipes.createRecipe(fixture.home, {
    id: newId(RecipeId),
    output_food_id: newId(FoodId),
    name: "Test Bread",
    type: "main",
    steps: [{ id: step, text: "Bake.", original_text: null }],
    ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: flour, amount: 120, original_text: "1 cup Test flour", original_amount: 1, original_unit: "cup" }],
    ai_import: { text: "Test Bread" },
  });
}

const linesOf = (view: Awaited<ReturnType<typeof imported>>, amount: number) => view.ingredients.map((row) => ({ id: row.id, food_id: row.food_id ?? newId(FoodId), amount }));

test("it saves the amounts, verifies the recipe and keeps the originals; sent again it changes nothing", async () => {
  const fixture = newFixture();
  const view = await imported(fixture);
  const input = { id: view.recipe.id, expected_updated_at: view.recipe.updated_at, lines: linesOf(view, 130) };
  const done = await fixture.recipes.convertRecipe(fixture.home, input);
  expect(done.recipe).toMatchObject({ unverified: false, unconverted: false, original_text: "Test Bread" });
  expect(done.ingredients).toMatchObject([{ original_text: "1 cup Test flour", original_amount: 1, original_unit: "cup" }]);
  expect(Number(done.ingredients[0]?.amount)).toBe(130_000);
  expect(await fixture.recipes.convertRecipe(fixture.home, input)).toEqual(done);
});

test("an AI amount left as it is still verifies, and saving in the editor never does", async () => {
  const fixture = newFixture();
  const view = await imported(fixture);
  const saved = await fixture.recipes.updateRecipe(fixture.home, { ...inputOf(view), name: "Test Loaf" });
  expect(saved.recipe.unverified).toBe(true);
  const done = await fixture.recipes.convertRecipe(fixture.home, { id: saved.recipe.id, expected_updated_at: saved.recipe.updated_at, lines: linesOf(saved, 120) });
  expect(done.recipe.unverified).toBe(false);
});

test("it is refused if the recipe changed since it was read, or a line is missing", async () => {
  const fixture = newFixture();
  const view = await imported(fixture);
  await fixture.recipes.updateRecipe(fixture.home, { ...inputOf(view), name: "Test Loaf" });
  const input = { id: view.recipe.id, expected_updated_at: view.recipe.updated_at, lines: linesOf(view, 130) };
  expect(await refusal(() => fixture.recipes.convertRecipe(fixture.home, input))).toMatchObject({ code: "changed_since_read" });
  expect(await refusal(() => fixture.recipes.convertRecipe(fixture.home, { ...input, lines: [] }))).toMatchObject({ code: "invalid_input", field: "lines" });
});

test("a pasted recipe is converted", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test rice");
  const pasted = await fixture.recipes.importRecipe(fixture.home, { id: newId(RecipeId), output_food_id: newId(FoodId), name: "Test Bowl", ingredients: "a handful of something", steps: "Mix." });
  expect(pasted.recipe.unconverted).toBe(true);
  const done = await fixture.recipes.convertRecipe(fixture.home, { id: pasted.recipe.id, expected_updated_at: pasted.recipe.updated_at, lines: pasted.ingredients.map((row) => ({ id: row.id, food_id: rice, amount: 40 })) });
  expect(done.recipe.unconverted).toBe(false);
  expect(done.ingredients.map((row) => row.original_text)).toEqual(["a handful of something"]);
});
