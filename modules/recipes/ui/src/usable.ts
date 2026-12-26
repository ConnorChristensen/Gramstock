// A line with a food and an amount, which every line of a converted recipe has (E9a). Screens that calculate or
// cook show only converted recipes.
import type { IngredientWire } from "@gramstock/recipes-contract/wire";

export type UsableLine = IngredientWire & { readonly food_id: NonNullable<IngredientWire["food_id"]>; readonly amount: number };

export function isUsable(row: IngredientWire): row is UsableLine {
  return row.food_id !== null && row.amount !== null;
}
