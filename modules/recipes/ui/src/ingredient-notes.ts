// What is said under an ingredient's name, on the recipe's page and in cook mode.
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { IngredientWire } from "@gramstock/recipes-contract/wire";
import { isDish } from "./foods.ts";
import type { RecipesMessages } from "./messages.ts";

/** The line's note, the recipe it comes from, whether it is optional or gone. */
export function ingredientNotes(t: RecipesMessages, row: IngredientWire, food: FoodViewWire | undefined): string[] {
  return [
    row.note,
    food !== undefined && isDish(food) ? t("from_recipe", { name: food.food.name }) : null,
    row.optional ? t("optional") : null,
    food !== undefined && food.food.archived_at !== null ? t("food_deleted") : null,
  ].filter((note) => note !== null);
}
