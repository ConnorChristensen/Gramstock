// E2, E3, E7: what a recipe's batch weighs, and its amounts for another batch size. Amounts are whole thousandths.
import type { FinishedWeight } from "@gramstock/recipes-contract/inputs";
import type { RecipeRecord } from "@gramstock/recipes-contract/records";
import { gram, Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import type { UsableLine, UsableRow } from "./usable.ts";

/**
 * The sum of the ingredients, in grams. A millilitre counts as a gram: B8a's middle value, 1 g/ml, used for the
 * estimate only. Null when there are no ingredients. Throws an AmountError over the largest amount.
 */
export function ingredientSum(ingredients: readonly UsableLine[]): Grams | null {
  if (ingredients.length === 0) {
    return null;
  }
  return ingredients.reduce((sum, ingredient) => gram.add(sum, Grams.parse(ingredient.amount)), gram.of(0));
}

export function finishedWeightOf(recipe: RecipeRecord, ingredients: readonly UsableLine[]): FinishedWeight {
  if (!recipe.no_cooking && recipe.finished_weight_g !== null) {
    return { weight_g: recipe.finished_weight_g, estimated: false };
  }
  const sum = ingredientSum(ingredients);
  // A "no cooking" recipe's sum is its weight, so there is nothing left to weigh.
  return { weight_g: sum, estimated: !recipe.no_cooking && sum !== null };
}

/** `amount × target ÷ finished`, rounded to the nearest thousandth; computed in integers, so nothing drifts. */
export function scaled(amount: UsableLine["amount"], target: Grams, finished: Grams): number {
  const doubled = BigInt(amount) * BigInt(target) * 2n + BigInt(finished);
  return Number(doubled / (BigInt(finished) * 2n));
}

/** An amount scaled by the same factor, still a whole number of thousandths of the food's measure. */
export function scaledIngredient(ingredient: UsableRow, target: Grams, finished: Grams): UsableRow {
  return { ...ingredient, amount: Millilitres.parse(scaled(ingredient.amount, target, finished)) };
}
