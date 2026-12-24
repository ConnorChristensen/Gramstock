// How the recipes records cross the HTTP API: the module holds an amount as whole thousandths, the API carries
// it as a JSON number in g or ml with at most 3 decimals (ERD section 9). The `…ToWire` functions are the only
// place thousandths become numbers.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { FinishedWeight, LineStock, RecipeSummary, RecipeView, ScaledRecipe, StockCheck } from "./inputs.ts";
import { IngredientRecord, RecipeRecord } from "./records.ts";

export const RecipeWire = RecipeRecord.extend({ finished_weight_g: WireAmount.nullable() });
export type RecipeWire = z.infer<typeof RecipeWire>;

export const IngredientWire = IngredientRecord.extend({ amount: WireAmount });
export type IngredientWire = z.infer<typeof IngredientWire>;

export const FinishedWeightWire = FinishedWeight.extend({ weight_g: WireAmount.nullable() });
export type FinishedWeightWire = z.infer<typeof FinishedWeightWire>;

export const RecipeViewWire = RecipeView.extend({ recipe: RecipeWire, ingredients: z.array(IngredientWire), finished: FinishedWeightWire });
export type RecipeViewWire = z.infer<typeof RecipeViewWire>;

export const RecipeSummaryWire = RecipeSummary.extend({ recipe: RecipeWire, finished: FinishedWeightWire });
export type RecipeSummaryWire = z.infer<typeof RecipeSummaryWire>;

export const ScaledRecipeWire = ScaledRecipe.extend({ target_g: WireAmount, ingredients: z.array(IngredientWire) });
export type ScaledRecipeWire = z.infer<typeof ScaledRecipeWire>;

const [NotStockedLine, StockedLine] = LineStock.options;
export const LineStockWire = z.discriminatedUnion("status", [NotStockedLine, StockedLine.extend({ in_stock: WireAmount, frozen: WireAmount, need: WireAmount, have: WireAmount })]);
export type LineStockWire = z.infer<typeof LineStockWire>;

export const StockCheckWire = StockCheck.extend({ lines: z.array(LineStockWire) });
export type StockCheckWire = z.infer<typeof StockCheckWire>;

export function recipeToWire(recipe: RecipeRecord): RecipeWire {
  return { ...recipe, finished_weight_g: recipe.finished_weight_g === null ? null : toNumber(recipe.finished_weight_g) };
}

function ingredientToWire(row: IngredientRecord): IngredientWire {
  return { ...row, amount: toNumber(row.amount) };
}

function finishedToWire(finished: FinishedWeight): FinishedWeightWire {
  return { ...finished, weight_g: finished.weight_g === null ? null : toNumber(finished.weight_g) };
}

export function recipeViewToWire(view: RecipeView): RecipeViewWire {
  return { ...view, recipe: recipeToWire(view.recipe), ingredients: view.ingredients.map(ingredientToWire), finished: finishedToWire(view.finished) };
}

export function summaryToWire(summary: RecipeSummary): RecipeSummaryWire {
  return { ...summary, recipe: recipeToWire(summary.recipe), finished: finishedToWire(summary.finished) };
}

export function scaledToWire(scaled: ScaledRecipe): ScaledRecipeWire {
  return { ...scaled, target_g: toNumber(scaled.target_g), ingredients: scaled.ingredients.map(ingredientToWire) };
}

function lineToWire(line: LineStock): LineStockWire {
  if (line.status === "not_stocked") {
    return line;
  }
  return { ...line, in_stock: toNumber(line.in_stock), frozen: toNumber(line.frozen), need: toNumber(line.need), have: toNumber(line.have) };
}

export function stockCheckToWire(check: StockCheck): StockCheckWire {
  return { ...check, lines: check.lines.map(lineToWire) };
}
