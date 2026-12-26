// The lines everything that calculates works from: stock, weights, scaling and cooking. They are kept apart from
// the stored rows, which may lack a food or an amount (E9a).
import type { IngredientRecord, RecipeRecord } from "@gramstock/recipes-contract/records";
import type { FoodId } from "@gramstock/shared/ids";

export type UsableRow = IngredientRecord & { readonly food_id: FoodId; readonly amount: NonNullable<IngredientRecord["amount"]> };

/** What a line asks for: an ingredient of a recipe, or a food picked for a template's part. */
export type UsableLine = Pick<UsableRow, "food_id" | "amount" | "optional">;

export function isUsable(row: IngredientRecord): row is UsableRow {
  return row.food_id !== null && row.amount !== null;
}

/** None at all while the recipe is unconverted (E9a): it is then like a recipe without ingredients. */
export function usableLines(recipe: RecipeRecord, rows: readonly IngredientRecord[]): UsableRow[] {
  return recipe.unconverted ? [] : rows.filter(isUsable);
}
