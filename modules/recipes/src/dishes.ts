// What a calculation over stock needs of the stored recipes: the dishes that can be made, and planned meals as the
// ingredients they take (E5, E8, F9).
import type { MealToCheck } from "@gramstock/recipes-contract/inputs";
import type { IngredientRecord, RecipeRecord } from "@gramstock/recipes-contract/records";
import { MAX_AMOUNT } from "@gramstock/shared/amounts/shared";
import type { Grams } from "@gramstock/shared/amounts/gram";
import { FoodId, RecipeId } from "@gramstock/shared/ids";
import type { Dish } from "./cookable.ts";
import { loopFrom } from "./loops.ts";
import type { Uses } from "./loops.ts";
import type { Meal } from "./meals.ts";
import { fail, positiveGrams } from "./support.ts";
import type { UsableRow } from "./usable.ts";
import { finishedWeightOf, scaled, scaledIngredient } from "./weight.ts";

/** A recipe that isn't deleted, with its ingredients in step order. */
export interface StandingRecipe {
  readonly recipe: RecipeRecord;
  /** The stored rows, to say and search what it holds. */
  readonly rows: readonly IngredientRecord[];
  /** What to calculate with. */
  readonly ingredients: UsableRow[];
}

/** F14, F15: made for one meal, from a template or from what was logged. It is no recipe of the household: not listed, and nothing is made from it. */
export function isMealRecipe(recipe: RecipeRecord): boolean {
  return recipe.from_template_id !== null || recipe.of_meal;
}

/** The dishes that can be made, by their food. */
export function dishesOf(recipes: readonly StandingRecipe[]): Map<FoodId, Dish> {
  const dishes = new Map<FoodId, Dish>();
  for (const { recipe, ingredients } of recipes) {
    const finished = finishedWeightOf(recipe, ingredients).weight_g;
    if (finished !== null && ingredients.length > 0) {
      dishes.set(recipe.output_food_id, { ingredients, finished });
    }
  }
  return dishes;
}

/** The amounts for a batch of `target`, refused if one is more than can be held. */
export function scaledTo(ingredients: readonly UsableRow[], target: Grams, finished: Grams): UsableRow[] {
  if (ingredients.some((ingredient) => scaled(ingredient.amount, target, finished) > MAX_AMOUNT * 1000)) {
    return fail({ code: "invalid_amount", field: "target_g", reason: "amount_too_large" });
  }
  return ingredients.map((ingredient) => scaledIngredient(ingredient, target, finished));
}

/** The recipes and foods that meals name, their amounts checked. */
export type WantedMeal =
  | { readonly id: string; readonly kind: "recipe"; readonly recipe_id: RecipeId; readonly target: Grams }
  | { readonly id: string; readonly kind: "food"; readonly food_id: FoodId; readonly amount: number };

export function wantedMeals(meals: readonly MealToCheck[]): WantedMeal[] {
  return meals.map(({ id, what }): WantedMeal =>
    what.kind === "recipe"
      ? { id, kind: what.kind, recipe_id: RecipeId.parse(what.recipe_id), target: positiveGrams(what.target_g, "target_g") }
      : { id, kind: what.kind, food_id: FoodId.parse(what.food_id), amount: positiveGrams(what.amount, "amount") },
  );
}

/** The household's own recipes, and the bowls these meals cook. */
export function recipesFor(meals: readonly WantedMeal[], stored: readonly StandingRecipe[]): StandingRecipe[] {
  const cooked = new Set(meals.flatMap((meal) => (meal.kind === "recipe" ? [meal.recipe_id] : [])));
  return stored.filter(({ recipe }) => !isMealRecipe(recipe) || cooked.has(recipe.id));
}

/** What each meal takes: its batch's ingredients or its food. Nothing can be said of a recipe that is deleted, in a loop, or has no ingredients. */
export function mealsOf(wanted: readonly WantedMeal[], stored: readonly StandingRecipe[], uses: Uses): Meal[] {
  return wanted.map((meal): Meal => {
    if (meal.kind === "food") {
      return { id: meal.id, ingredients: null, food_id: meal.food_id, amount: meal.amount };
    }
    const found = stored.find((row) => row.recipe.id === meal.recipe_id);
    const finished = found === undefined ? null : finishedWeightOf(found.recipe, found.ingredients).weight_g;
    if (found === undefined || finished === null || found.ingredients.length === 0 || loopFrom(uses, meal.recipe_id) !== null) {
      return { id: meal.id, unknown: true };
    }
    return { id: meal.id, ingredients: scaledTo(found.ingredients, meal.target, finished) };
  });
}
