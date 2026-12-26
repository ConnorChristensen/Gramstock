// The lines everything that calculates works from: stock, weights, scaling and cooking. They are kept apart from
// the stored rows, which may come to lack a food or an amount (E9a).
import type { IngredientRecord, RecipeRecord } from "@gramstock/recipes-contract/records";

export type UsableRow = IngredientRecord;

/** What a line asks for: an ingredient of a recipe, or a food picked for a template's part. */
export type UsableLine = Pick<UsableRow, "food_id" | "amount" | "optional">;

export function usableLines(_recipe: RecipeRecord, rows: readonly IngredientRecord[]): UsableRow[] {
  return [...rows];
}
