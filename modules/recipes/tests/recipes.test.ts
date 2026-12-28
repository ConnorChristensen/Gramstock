// E1: recipes are saved whole, with their dish in the food list; what is refused; repeating a request.
import { expect, test } from "bun:test";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import { createMemoryStorage } from "@gramstock/recipes-memory/memory-storage";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { FoodId, newId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { contextFor, draft, inputOf, make, newFixture, refusal } from "./support.ts";
import { isUsable } from "../src/usable.ts";

test("a recipe is made with its dish, and read back with steps and ingredients in step order", async () => {
  const fixture = newFixture();
  const beans = fixture.catalog.product("Test Beans");
  const oil = fixture.catalog.product("Test Oil", "ml");
  const [fry, simmer] = [newId(RecipeStepId), newId(RecipeStepId)];
  const input = {
    id: newId(RecipeId),
    output_food_id: newId(FoodId),
    name: "  Test Chili ",
    type: "main" as const,
    steps: [{ id: fry, text: "Fry" }, { id: simmer, text: "Simmer" }],
    // Sent mixed up: a step's ingredients keep the order sent, and come back in step order.
    ingredients: [
      { id: newId(RecipeIngredientId), step_id: simmer, food_id: beans, amount: 400.125 },
      { id: newId(RecipeIngredientId), step_id: fry, food_id: oil, amount: 15, optional: true, note: "or butter" },
      { id: newId(RecipeIngredientId), step_id: simmer, food_id: oil, amount: 1 },
    ],
  };
  const view = await fixture.recipes.createRecipe(fixture.home, input);
  expect<string>(view.recipe.name).toBe("Test Chili");
  expect(view.steps.map((step) => [step.position, String(step.text)])).toEqual([[0, "Fry"], [1, "Simmer"]]);
  expect(view.ingredients.filter(isUsable).map((row) => [row.step_id, row.position, toNumber(row.amount)])).toEqual([[fry, 0, 15], [simmer, 0, 400.125], [simmer, 1, 1]]);
  expect(view.ingredients[0]).toMatchObject({ optional: true, note: "or butter" });
  expect(view.loop).toBeNull();
  expect(fixture.catalog.nameOf(input.output_food_id)).toBe("Test Chili");
  expect(await fixture.recipes.getRecipe(fixture.home, { id: input.id })).toEqual(view);
  expect((await fixture.recipes.recipeOfFood(fixture.home, { food_id: input.output_food_id }))?.id).toBe(view.recipe.id);
  expect(await fixture.recipes.recipeOfFood(fixture.home, { food_id: beans })).toBeNull();
});

test("the list has every recipe not deleted, by name, with the foods it uses", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  await make(fixture, "Test Soup", [[rice, 100]]);
  const gone = await make(fixture, "Test Gone");
  await make(fixture, "Test Chili", [[rice, 100], [rice, 50]]);
  await fixture.recipes.archiveRecipe(fixture.home, { id: gone.recipe.id });
  const list = await fixture.recipes.listRecipes(fixture.home);
  expect(list.map((row) => String(row.recipe.name))).toEqual(["Test Chili", "Test Soup"]);
  expect(list[0]?.food_ids).toEqual([rice]);
});

test("what can't be saved is refused, and nothing is made: no dish either", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const removed = fixture.catalog.product("Test Removed");
  fixture.catalog.remove(removed);
  const unknown = newId(FoodId);
  const refused = async (changes: Partial<ReturnType<typeof draft>>) =>
    refusal(() => fixture.recipes.createRecipe(fixture.home, { ...draft("Test Chili", [[rice, 100]]), ...changes }));
  const withAmount = (amount: number) => refusal(() => fixture.recipes.createRecipe(fixture.home, draft("Test Chili", [[rice, amount]])));

  expect(await refused({ steps: [], ingredients: [] })).toEqual({ code: "no_steps" });
  expect((await refused({ name: " " })).code).toBe("invalid_input");
  expect(await withAmount(0)).toEqual({ code: "invalid_input", field: "ingredients.0.amount", reason: "too_small" });
  expect(await withAmount(-1)).toEqual({ code: "invalid_amount", field: "ingredients.0.amount", reason: "negative_amount" });
  expect(await withAmount(1.0001)).toEqual({ code: "invalid_amount", field: "ingredients.0.amount", reason: "too_many_decimals" });
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, draft("Test Chili", [[unknown, 1]])))).toEqual({ code: "food_not_found", food_id: unknown });
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, draft("Test Chili", [[removed, 1]])))).toEqual({ code: "food_archived", food_id: removed });
  expect((await refused({ steps: [{ id: newId(RecipeStepId), text: "Other" }] })).code).toBe("unknown_step");
  expect(await refused({ finished_weight_g: 0 })).toEqual({ code: "invalid_input", field: "finished_weight_g", reason: "too_small" });
  expect(await refused({ finished_weight_g: 500, no_cooking: true })).toEqual({ code: "no_cooking_has_no_finished_weight" });
  // The dish's ID is another food's.
  expect(await refused({ output_food_id: rice })).toMatchObject({ code: "recipe_loop" });
  expect(await refused({ output_food_id: fixture.catalog.product("Test Other") })).toMatchObject({ code: "id_in_use" });

  expect(fixture.catalog.saved).toBe(0);
  expect(await fixture.recipes.listRecipes(fixture.home)).toEqual([]);
});

test("an ID that belongs to another recipe is refused", async () => {
  const fixture = newFixture();
  const first = await make(fixture, "Test Chili");
  const step = first.steps[0]?.id ?? newId(RecipeStepId);
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...draft("Test Soup"), steps: [{ id: step, text: "Taken" }] }))).toEqual({ code: "id_in_use", id: step });
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...draft("Test Soup"), id: first.recipe.id }))).toEqual({ code: "id_in_use", id: first.recipe.id });
  expect(await refusal(() => fixture.recipes.createRecipe(fixture.home, { ...draft("Test Soup"), output_food_id: first.recipe.output_food_id }))).toEqual({ code: "id_in_use", id: first.recipe.output_food_id });
});

test("the same create again returns the recipe and changes nothing", async () => {
  const fixture = newFixture();
  const input = draft("Test Chili", [[fixture.catalog.product("Test Rice"), 100]]);
  const first = await fixture.recipes.createRecipe(fixture.home, input);
  fixture.advance(1000);
  expect(await fixture.recipes.createRecipe(fixture.home, input)).toEqual(first);
  expect(fixture.catalog.saved).toBe(1);
});

test("a save replaces the recipe, renames the dish, and is checked against what was read", async () => {
  const fixture = newFixture();
  const rice = fixture.catalog.product("Test Rice");
  const first = await make(fixture, "Test Chili", [[rice, 100]]);
  fixture.advance(1000);
  const change = { ...inputOf(first), name: "Test Chili 2", finished_weight_g: 1500 };
  const second = await fixture.recipes.updateRecipe(fixture.home, change);
  expect<string>(second.recipe.name).toBe("Test Chili 2");
  expect(fixture.catalog.nameOf(first.recipe.output_food_id)).toBe("Test Chili 2");
  expect(second.finished.estimated).toBe(false);
  expect(second.recipe.finished_weight_set_at).toBe(second.recipe.updated_at);
  expect(second.recipe.created_at).toBe(first.recipe.created_at);
  expect(second.ingredients[0]?.created_at).toBe(first.ingredients[0]?.created_at);
  // The same save again is a retry: nothing changes, though its version is now old.
  expect(await fixture.recipes.updateRecipe(fixture.home, change)).toEqual(second);
  // Another change based on the old version is refused, and the dish keeps its name.
  expect(await refusal(() => fixture.recipes.updateRecipe(fixture.home, { ...inputOf(first), name: "Test Other" }))).toEqual({
    code: "changed_since_read",
    recipe_id: first.recipe.id,
    current_updated_at: second.recipe.updated_at,
  });
  expect(fixture.catalog.nameOf(first.recipe.output_food_id)).toBe("Test Chili 2");
});

test("deleting a recipe archives it and its dish; it can be read but not saved, and deleting again changes nothing", async () => {
  const fixture = newFixture();
  const first = await make(fixture, "Test Chili");
  const deleted = await fixture.recipes.archiveRecipe(fixture.home, { id: first.recipe.id });
  expect(deleted.recipe.archived_at).not.toBeNull();
  expect(fixture.catalog.foods.get(first.recipe.output_food_id)?.food.archived_at).not.toBeNull();
  expect(await fixture.recipes.archiveRecipe(fixture.home, { id: first.recipe.id })).toEqual(deleted);
  expect(await refusal(() => fixture.recipes.updateRecipe(fixture.home, inputOf(deleted)))).toEqual({ code: "recipe_archived", recipe_id: first.recipe.id });
});

test("a save that failed between the two modules is finished by sending it again", async () => {
  const inner = createMemoryStorage();
  let failWrites = false;
  const flaky: RecipesStorage = {
    transaction: (work) =>
      inner.transaction((tx) =>
        work({
          ...tx,
          replaceContents: (recipeId, steps, ingredients) => (failWrites ? Promise.reject(new Error("the power went")) : tx.replaceContents(recipeId, steps, ingredients)),
        }),
      ),
  };
  const fixture = newFixture(flaky);
  const input = draft("Test Chili", [[fixture.catalog.product("Test Rice"), 100]]);

  failWrites = true;
  await expect(fixture.recipes.createRecipe(fixture.home, input)).rejects.toThrow("the power went");
  expect(fixture.catalog.nameOf(input.output_food_id)).toBe("Test Chili");
  expect(await fixture.recipes.listRecipes(fixture.home)).toEqual([]);
  failWrites = false;
  const made = await fixture.recipes.createRecipe(fixture.home, input);
  expect<string>(made.recipe.name).toBe("Test Chili");

  fixture.advance(1000);
  const change = { ...inputOf(made), name: "Test Chili 2" };
  failWrites = true;
  await expect(fixture.recipes.updateRecipe(fixture.home, change)).rejects.toThrow("the power went");
  failWrites = false;
  expect<string>((await fixture.recipes.updateRecipe(fixture.home, change)).recipe.name).toBe("Test Chili 2");
});

test("reading needs recipes:read and writing recipes:write", async () => {
  const fixture = newFixture();
  const none = contextFor([]);
  expect(await refusal(() => fixture.recipes.listRecipes(none))).toEqual({ code: "permission_denied", permission: "recipes:read" });
  expect(await refusal(() => fixture.recipes.createRecipe(none, draft("Test Chili")))).toEqual({ code: "permission_denied", permission: "recipes:write" });
});
