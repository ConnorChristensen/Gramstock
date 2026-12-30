// K7: a recipe AI converted is saved with what it came from, and is not verified.
import { expect, test } from "bun:test";
import { newId, RecipeId, RecipeIngredientId, RecipeStepId, FoodId } from "@gramstock/shared/ids";
import { inputOf, newFixture, refusal } from "./support.ts";

function imported(fixture: ReturnType<typeof newFixture>) {
  const flour = fixture.catalog.product("Test flour");
  const step = newId(RecipeStepId);
  return {
    id: newId(RecipeId),
    output_food_id: newId(FoodId),
    name: "Test Bread",
    type: "main" as const,
    steps: [{ id: step, text: "Bake at 180 °C.", original_text: "Bake at 350°F." }],
    ingredients: [{ id: newId(RecipeIngredientId), step_id: step, food_id: flour, amount: 120, original_text: "1 cup Test flour", original_amount: 1, original_unit: "cup" as const }],
    ai_import: { text: "Test Bread\r\n1 cup Test flour\r\nBake at 350°F." },
  };
}

test("it keeps the text and each original, says it is not verified, and saving it again changes neither", async () => {
  const fixture = newFixture();
  const input = imported(fixture);
  const view = await fixture.recipes.createRecipe(fixture.home, input);
  expect(view.recipe).toMatchObject({ unverified: true, unconverted: false, original_text: input.ai_import.text });
  expect(view.steps.map((step) => step.original_text)).toEqual(["Bake at 350°F."]);
  expect(view.ingredients).toMatchObject([{ original_text: "1 cup Test flour", original_amount: 1, original_unit: "cup" }]);
  expect(await fixture.recipes.createRecipe(fixture.home, input)).toEqual(view);
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...input, ai_import: { text: "Other" } }))).toMatchObject({ code: "id_in_use" });

  const saved = await fixture.recipes.updateRecipe(fixture.home, { ...inputOf(view), name: "Test Loaf" });
  expect(saved.recipe).toMatchObject({ unverified: true, original_text: input.ai_import.text });
  expect(saved.steps.map((step) => step.original_text)).toEqual(["Bake at 350°F."]);
  expect(saved.ingredients).toMatchObject([{ original_amount: 1, original_unit: "cup" }]);
});

test("a recipe typed in has no originals", async () => {
  const fixture = newFixture();
  const input = imported(fixture);
  const view = await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...input, ai_import: null }));
  expect(view).toEqual({ code: "invalid_input", field: "steps.0.original_text", reason: "not_imported" });
});

test("a recipe from a link keeps the link and no text", async () => {
  const fixture = newFixture();
  const input = imported(fixture);
  const url = "https://www.example.com/recipes/test-bread";
  const view = await fixture.recipes.createRecipe(fixture.home, { ...input, ai_import: { url } });
  expect(view.recipe).toMatchObject({ unverified: true, original_url: url, original_text: null });
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...input, ai_import: { url: `${url}-2` } }))).toMatchObject({ code: "id_in_use" });
  const saved = await fixture.recipes.updateRecipe(fixture.home, { ...inputOf(view), name: "Test Loaf" });
  expect(saved.recipe.original_url).toBe(url);
});

test.each(["not a link", "ftp://www.example.com/recipe", "https://localhost/recipe"])("%s is no link to a recipe", async (url) => {
  const fixture = newFixture();
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...imported(fixture), ai_import: { url } }))).toMatchObject({ code: "invalid_input" });
});
