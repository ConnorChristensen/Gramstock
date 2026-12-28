// What the recipes tests share: the module on the in-memory adapter and a fake catalog, a clock moved by hand,
// a request context, and a way to read the code of a refusal.
import { expect } from "bun:test";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import type { RecipesError } from "@gramstock/recipes-contract/errors";
import type { CreateRecipeInput, RecipeView, UpdateRecipeInput } from "@gramstock/recipes-contract/inputs";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import { createMemoryStorage } from "@gramstock/recipes-memory/memory-storage";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { FoodId, newId, PersonId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplatePartId, UserId } from "@gramstock/shared/ids";
import { RequestContext } from "@gramstock/shared/request-context";
import { createRecipes } from "../src/recipes.ts";
import { usableLines } from "../src/usable.ts";
import type { RecipesModule } from "../src/recipes.ts";
import type { TemplatePartInput } from "@gramstock/recipes-contract/inputs";
import { FakeCatalog } from "./fake-catalog.ts";
import { FakeStock } from "./fake-stock.ts";

export function contextFor(permissions: string[] = ["recipes:read", "recipes:write", "catalog:read", "catalog:write", "stock:read"]): RequestContext {
  return RequestContext.parse({ user: newId(UserId), person: newId(PersonId), locale: "en-US", time_zone: "Europe/London", role: "owner", permissions });
}

export interface Fixture {
  readonly recipes: RecipesModule;
  readonly catalog: FakeCatalog;
  readonly stock: FakeStock;
  readonly storage: RecipesStorage;
  readonly home: RequestContext;
  /** Moves the clock forward; it never moves by itself. */
  readonly advance: (ms: number) => void;
}

export function newFixture(storage: RecipesStorage = createMemoryStorage()): Fixture {
  let millis = Date.parse("2026-03-01T10:00:00.000Z");
  const catalog = new FakeCatalog();
  const stock = new FakeStock(catalog);
  const recipes = createRecipes({ storage, catalog, stock, now: () => timestampFromMillis(millis) });
  return {
    recipes,
    catalog,
    stock,
    storage,
    home: contextFor(),
    advance: (ms) => {
      millis += ms;
    },
  };
}

/** A recipe with one step holding these amounts of these foods. */
export function draft(name: string, ingredients: readonly (readonly [FoodId, number])[] = []): CreateRecipeInput & { id: RecipeId; output_food_id: FoodId } {
  const step = newId(RecipeStepId);
  return {
    id: newId(RecipeId),
    output_food_id: newId(FoodId),
    name,
    type: "main",
    steps: [{ id: step, text: "Test step" }],
    ingredients: ingredients.map(([food, amount]) => ({ id: newId(RecipeIngredientId), step_id: step, food_id: food, amount })),
  };
}

export async function make(fixture: Fixture, name: string, ingredients: readonly (readonly [FoodId, number])[] = []): Promise<RecipeView> {
  return fixture.recipes.createRecipe(fixture.home, draft(name, ingredients));
}

/** The input that saves a recipe as it is, to change from. */
export function inputOf(view: RecipeView): UpdateRecipeInput {
  const { recipe } = view;
  return {
    id: recipe.id,
    expected_updated_at: recipe.updated_at,
    name: recipe.name,
    type: recipe.type ?? "main",
    no_cooking: recipe.no_cooking,
    finished_weight_g: recipe.finished_weight_g === null ? null : toNumber(recipe.finished_weight_g),
    steps: view.steps.map(({ id, text }) => ({ id, text })),
    ingredients: usableLines(view.recipe, view.ingredients).map(({ id, step_id, food_id, amount, optional, note }) => ({ id, step_id, food_id, amount: toNumber(amount), optional, note })),
  };
}

export async function refusal(work: () => Promise<unknown>): Promise<RecipesError> {
  try {
    await work();
  } catch (error) {
    if (error instanceof RecipesFailure) {
      return error.error;
    }
    throw error;
  }
  return expect.unreachable("the call was not refused");
}

/** A part as sent, of foods allowed by themselves, each a row with its amount; 1 and 1 unless said otherwise. */
export function group(foods: readonly (readonly [FoodId, number])[], options: Partial<TemplatePartInput> = {}): TemplatePartInput & { id: RecipeTemplatePartId } {
  const rows = foods.map(([food_id, amount_each]) => ({ food_id, amount_each }));
  return { name: "Test Part", min_count: 1, max_count: 1, rows, ...options, id: RecipeTemplatePartId.parse(options.id ?? newId(RecipeTemplatePartId)) };
}
