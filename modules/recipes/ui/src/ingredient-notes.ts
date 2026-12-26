// What is said under an ingredient's name, on the recipe's page and in cook mode.
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import { isDish } from "./foods.ts";
import type { RecipesMessages } from "./messages.ts";

/** The line's note, the recipe it comes from, whether it is optional or gone. */
export function ingredientNotes(t: RecipesMessages, row: { readonly note: string | null; readonly optional: boolean }, food: FoodViewWire | undefined): string[] {
  return [
    row.note,
    food !== undefined && isDish(food) ? t("from_recipe", { name: food.food.name }) : null,
    row.optional ? t("optional") : null,
    food !== undefined && food.food.archived_at !== null ? t("food_deleted") : null,
  ].filter((note) => note !== null);
}

/**
 * The same for the lines of one food listed together: each note once, and "optional" only when all of them are. When
 * only some are, it says how much: `optionalAmount` is what the optional lines come to, as the screen shows amounts.
 */
export function togetherNotes(t: RecipesMessages, rows: readonly { readonly note: string | null; readonly optional: boolean }[], food: FoodViewWire | undefined, optionalAmount: () => string): string[] {
  const optional = rows.map((row) => row.optional);
  const all = optional.every(Boolean);
  const notes = new Set(rows.flatMap((row) => ingredientNotes(t, { note: row.note, optional: all }, food)));
  return !all && optional.some(Boolean) ? [...notes, t("part_optional", { amount: optionalAmount() })] : [...notes];
}
