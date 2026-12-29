// E9a: a pasted recipe, read and imported through the module, and what an unconverted one refuses.
import { expect, test } from "bun:test";
import { createRouterClient, ORPCError } from "@orpc/server";
import type { CookWorkflows } from "@gramstock/recipes-contract/cook-workflows";
import { RecipesError } from "@gramstock/recipes-contract/errors";
import type { ImportRecipeInput, RecipeView, UpdateRecipeInput } from "@gramstock/recipes-contract/inputs";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { CookId, FoodId, newId, RecipeId, RecipeIngredientId } from "@gramstock/shared/ids";
import { createRecipesRouter } from "../src/router.ts";
import { draft, inputOf, newFixture, refusal } from "./support.ts";
import type { Fixture } from "./support.ts";

const INGREDIENTS = "For the batter:\r\n▢ ½ kg Test flour\r\n2 Test fruit, mashed 🍌\r\nsalt, to taste\r\n";
const STEPS = "Mash the fruit.\r\n\r\nAdd the flour.";

function paste(ingredients = INGREDIENTS, steps = STEPS, name = "Test Bread"): ImportRecipeInput & { id: RecipeId; output_food_id: FoodId } {
  return { id: newId(RecipeId), output_food_id: newId(FoodId), name, ingredients, steps };
}

function pantry(fixture: Fixture) {
  return { flour: fixture.catalog.product("Test flour"), fruit: fixture.catalog.product("Test fruit") };
}

test("reading says what each line becomes and writes nothing", async () => {
  const fixture = newFixture();
  const { flour, fruit } = pantry(fixture);
  const read = await fixture.recipes.readPasted(fixture.home, { ingredients: INGREDIENTS, steps: STEPS });
  expect(read).toEqual({
    lines: [
      { text: "▢ ½ kg Test flour", food_id: flour, amount: 500, optional: false, note: null, step: 1 },
      { text: "2 Test fruit, mashed 🍌", food_id: fruit, amount: null, optional: false, note: "mashed 🍌", step: 0 },
      { text: "salt, to taste", food_id: null, amount: null, optional: false, note: "to taste", step: 0 },
    ],
    headings: ["For the batter:"],
    steps: { texts: ["Mash the fruit.", "Add the flour."], by: "paragraphs" },
    problems: [],
  });
  expect(await fixture.recipes.listRecipes(fixture.home)).toEqual([]);
  expect(fixture.catalog.saved).toBe(0);
});

test("an import keeps the text byte for byte, places each line and says the recipe is unconverted", async () => {
  const fixture = newFixture();
  const { flour, fruit } = pantry(fixture);
  const input = paste();
  const view = await fixture.recipes.importRecipe(fixture.home, input);
  expect(view.recipe).toMatchObject({ unconverted: true, original_ingredients: INGREDIENTS, original_steps: STEPS, finished_weight_g: null });
  expect(view.steps.map((step) => [String(step.text), step.original_text])).toEqual([["Mash the fruit.", "Mash the fruit."], ["Add the flour.", "Add the flour."]]);
  const [first, second] = view.steps.map((step) => step.id);
  const lines = view.ingredients.map((row) => [row.step_id, row.food_id, row.amount === null ? null : toNumber(row.amount), row.original_text]);
  expect(new Set(lines.map((line) => JSON.stringify(line)))).toEqual(new Set([[second, flour, 500, "▢ ½ kg Test flour"], [first, fruit, null, "2 Test fruit, mashed 🍌"], [first, null, null, "salt, to taste"]].map((line) => JSON.stringify(line))));
  expect(view.finished.weight_g).toBeNull();
  expect(fixture.catalog.nameOf(input.output_food_id)).toBe("Test Bread");
  const [summary] = await fixture.recipes.listRecipes(fixture.home);
  expect(summary?.food_ids.length).toBe(2);
});

test("sending the same paste again makes one recipe; the same ID with other text is refused", async () => {
  const fixture = newFixture();
  const input = paste();
  const view = await fixture.recipes.importRecipe(fixture.home, input);
  // A food added since changes what the text would be read as, not the recipe.
  pantry(fixture);
  expect(await fixture.recipes.importRecipe(fixture.home, input)).toEqual(view);
  expect(await fixture.recipes.listRecipes(fixture.home)).toHaveLength(1);
  for (const other of [{ ...input, ingredients: `${INGREDIENTS} ` }, { ...input, name: "Test Other" }, { ...paste(), output_food_id: input.output_food_id }]) {
    expect(await refusal(() => fixture.recipes.importRecipe(fixture.home, other))).toMatchObject({ code: "id_in_use" });
  }
});

test("500 lines and 200 steps are the most, said before saving", async () => {
  const fixture = newFixture();
  const lines = (count: number) => Array.from({ length: count }, () => "salt").join("\n");
  const steps = (count: number) => Array.from({ length: count }, () => "Wait.").join("\n");
  expect((await fixture.recipes.readPasted(fixture.home, { ingredients: lines(500), steps: steps(200) })).problems).toEqual([]);
  expect((await fixture.recipes.readPasted(fixture.home, { ingredients: lines(501), steps: steps(201) })).problems).toEqual([
    { code: "too_many_lines", count: 501 },
    { code: "too_many_steps", count: 201 },
  ]);
  expect(await refusal(() => fixture.recipes.importRecipe(fixture.home, paste(lines(501))))).toEqual({ code: "paste_refused", problem: { code: "too_many_lines", count: 501 } });
  expect(await refusal(() => fixture.recipes.importRecipe(fixture.home, paste("salt", "x".repeat(4001))))).toEqual({ code: "paste_refused", problem: { code: "step_too_long", step: 1 } });
  expect(await refusal(() => fixture.recipes.importRecipe(fixture.home, paste(`salt, ${"x".repeat(201)}`)))).toMatchObject({ code: "paste_refused", problem: { code: "line_too_long" } });
  expect(await refusal(() => fixture.recipes.importRecipe(fixture.home, paste("salt", " \n ")))).toEqual({ code: "no_steps" });
  expect(fixture.catalog.saved).toBe(0);
});

test("a recipe whose every line has a food and a stated amount is converted at once", async () => {
  const fixture = newFixture();
  const { flour, fruit } = pantry(fixture);
  const view = await fixture.recipes.importRecipe(fixture.home, paste("250 g Test flour\n0.1 kg Test fruit"));
  expect(view.recipe.unconverted).toBe(false);
  expect(view.finished).toMatchObject({ weight_g: 350_000, estimated: true });
  expect((await fixture.recipes.planCook(fixture.home, { id: view.recipe.id })).recipe_id).toBe(view.recipe.id);
  // Saving it keeps each line's original text.
  const saved = await fixture.recipes.updateRecipe(fixture.home, { ...inputOf(view), name: "Test Loaf" });
  expect(saved.ingredients.map((row) => [row.food_id, row.original_text])).toEqual([[fruit, "0.1 kg Test fruit"], [flour, "250 g Test flour"]]);
  expect(saved.steps.map((step) => step.original_text)).toEqual(["Mash the fruit.", "Add the flour."]);
  expect(saved.recipe.original_ingredients).toBe("250 g Test flour\n0.1 kg Test fruit");
});

test("an unconverted recipe isn't cooked or scaled", async () => {
  const fixture = newFixture();
  pantry(fixture);
  const view = await fixture.recipes.importRecipe(fixture.home, paste());
  const { id } = view.recipe;
  const waiting = view.ingredients.filter((row) => row.amount === null).map((row) => row.id);
  const refused = { code: "not_converted", recipe_id: id, ingredient_ids: waiting } as const;
  expect(await refusal(() => fixture.recipes.planCook(fixture.home, { id }))).toEqual(refused);
  expect(await refusal(() => fixture.recipes.checkCook(fixture.home, { id: newId(CookId), recipe_id: id, made_g: 100, used: [], leftovers: null }))).toEqual(refused);
  expect(await fixture.recipes.checkStock(fixture.home, { id })).toBeNull();
  expect(await refusal(() => fixture.recipes.scaleRecipe(fixture.home, { id, target_g: 500 }))).toEqual({ code: "no_finished_weight", recipe_id: id });

  const noWorkflows: CookWorkflows = { cook: () => Promise.reject(new Error("not here")), logMeal: () => Promise.reject(new Error("not here")), undo: () => Promise.reject(new Error("not here")) };
  const client = createRouterClient(createRecipesRouter(fixture.recipes, noWorkflows), { context: { request: fixture.home } });
  const error: unknown = await client.planCook({ id }).then(() => null, (thrown: unknown) => thrown);
  expect(error instanceof ORPCError && error.defined ? [error.status, RecipesError.parse(error.data).code] : error).toEqual([422, "not_converted"]);
});

/** Every line of the view as a save sends it, unfinished ones included. */
function saveOf(view: RecipeView): UpdateRecipeInput {
  return {
    ...inputOf(view),
    ingredients: view.ingredients.map(({ id, step_id, food_id, amount, optional, note }) => ({ id, step_id, food_id, amount: amount === null ? null : toNumber(amount), optional, note })),
  };
}

test("an unconverted recipe is saved part by part, and converts with the last amount", async () => {
  const fixture = newFixture();
  const { flour, fruit } = pantry(fixture);
  const salt = fixture.catalog.product("Test salt");
  let view = await fixture.recipes.importRecipe(fixture.home, paste("2 Test fruit, mashed\n250 g mystery"));
  const lineWhere = (matched: boolean) => view.ingredients.find((row) => (row.food_id !== null) === matched)?.id ?? expect.unreachable("no such line");
  const [first, second] = [lineWhere(true), lineWhere(false)];
  // The metric amount of a line without its food, for the box once one is chosen.
  expect(view.stated).toEqual([{ ingredient_id: second, amount: 250, measure: "g" }]);

  const give = (id: typeof first, food_id: FoodId, amount: number | null) => ({
    ...saveOf(view),
    ingredients: saveOf(view).ingredients.map((row) => (row.id === id ? { ...row, food_id, amount } : row)),
  });
  view = await fixture.recipes.updateRecipe(fixture.home, give(first, fruit, 200));
  expect(view.recipe.unconverted).toBe(true);
  expect(new Set(view.ingredients.map((row) => row.original_text))).toEqual(new Set(["2 Test fruit, mashed", "250 g mystery"]));

  // No finished weight while a line is unfinished, and a line added by hand has to be complete.
  expect(await refusal(() => fixture.recipes.updateRecipe(fixture.home, { ...saveOf(view), finished_weight_g: 500 }))).toMatchObject({ code: "invalid_input", field: "finished_weight_g" });
  const added = { id: newId(RecipeIngredientId), step_id: saveOf(view).steps[0]?.id ?? expect.unreachable(), food_id: salt, amount: null };
  expect(await refusal(() => fixture.recipes.updateRecipe(fixture.home, { ...saveOf(view), ingredients: [...saveOf(view).ingredients, added] }))).toMatchObject({ code: "invalid_input" });

  view = await fixture.recipes.updateRecipe(fixture.home, give(second, flour, 250));
  expect(view.recipe.unconverted).toBe(false);
  expect(view.stated).toEqual([]);
  expect((await fixture.recipes.planCook(fixture.home, { id: view.recipe.id })).recipe_id).toBe(view.recipe.id);
  // Once converted, an amount can't be taken out again.
  expect(await refusal(() => fixture.recipes.updateRecipe(fixture.home, give(second, flour, null)))).toMatchObject({ code: "invalid_input" });
});

test("an unconverted recipe inside another is only what stock holds of its dish", async () => {
  const fixture = newFixture();
  pantry(fixture);
  const inner = await fixture.recipes.importRecipe(fixture.home, paste());
  const outer = await fixture.recipes.createRecipe(fixture.home, draft("Test Toast", [[inner.recipe.output_food_id, 100]]));
  const check = await fixture.recipes.checkStock(fixture.home, { id: outer.recipe.id });
  expect(check?.lines).toMatchObject([{ status: "stocked", have: 0, made_from: null }]);
  // Not made from its flour and fruit: the dish itself is what is missing.
  const plan = await fixture.recipes.planCook(fixture.home, { id: outer.recipe.id });
  expect(plan.stock?.shortfalls.map((short) => short.food_id)).toEqual([inner.recipe.output_food_id]);
});

test("E1, E9a: a pasted recipe has no type until a save from the editor gives it one, which can change", async () => {
  const fixture = newFixture();
  pantry(fixture);
  const imported = await fixture.recipes.importRecipe(fixture.home, paste());
  expect(imported.recipe.type).toBeNull();
  let view = imported;
  for (const type of ["side", "ingredient"] as const) {
    view = await fixture.recipes.updateRecipe(fixture.home, { ...inputOf(view), type, expected_updated_at: view.recipe.updated_at });
    expect(view.recipe.type).toBe(type);
    expect((await fixture.recipes.getRecipe(fixture.home, { id: view.recipe.id })).recipe.type).toBe(type);
  }
});
