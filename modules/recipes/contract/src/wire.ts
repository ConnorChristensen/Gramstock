// How the recipes records cross the HTTP API: the module holds an amount as whole thousandths, the API carries
// it as a JSON number in g or ml with at most 3 decimals (ERD section 9). The `…ToWire` functions are the only
// place thousandths become numbers.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { PackageWire } from "@gramstock/stock-contract/wire";
import { BowlPartView, CookPlan, MealPlan, CookStockPlan, FilledTemplate, FinishedWeight, LineStock, PlannedPackage, RecipeSummary, RecipeView, ScaledRecipe, StockCheck, TemplateFoodStock, TemplateStock } from "./inputs.ts";
import { CookRecord, IngredientRecord, RecipeRecord } from "./records.ts";

export const RecipeWire = RecipeRecord.extend({ finished_weight_g: WireAmount.nullable() });
export type RecipeWire = z.infer<typeof RecipeWire>;

export const CookWire = CookRecord.extend({ batch_g: WireAmount });
export type CookWire = z.infer<typeof CookWire>;

export const IngredientWire = IngredientRecord.extend({ amount: WireAmount.nullable() });
export type IngredientWire = z.infer<typeof IngredientWire>;

export const FinishedWeightWire = FinishedWeight.extend({ weight_g: WireAmount.nullable() });
export type FinishedWeightWire = z.infer<typeof FinishedWeightWire>;

export const RecipeViewWire = RecipeView.extend({ recipe: RecipeWire, ingredients: z.array(IngredientWire), finished: FinishedWeightWire, last_cook: CookWire.nullable() });
export type RecipeViewWire = z.infer<typeof RecipeViewWire>;

export const RecipeSummaryWire = RecipeSummary.extend({ recipe: RecipeWire, finished: FinishedWeightWire, last_cook: CookWire.nullable() });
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
  return { ...row, amount: row.amount === null ? null : toNumber(row.amount) };
}

function finishedToWire(finished: FinishedWeight): FinishedWeightWire {
  return { ...finished, weight_g: finished.weight_g === null ? null : toNumber(finished.weight_g) };
}

export function recipeViewToWire(view: RecipeView): RecipeViewWire {
  return { ...view, recipe: recipeToWire(view.recipe), ingredients: view.ingredients.map(ingredientToWire), finished: finishedToWire(view.finished), last_cook: view.last_cook === null ? null : cookToWire(view.last_cook) };
}

export function summaryToWire(summary: RecipeSummary): RecipeSummaryWire {
  return { ...summary, recipe: recipeToWire(summary.recipe), finished: finishedToWire(summary.finished), last_cook: summary.last_cook === null ? null : cookToWire(summary.last_cook) };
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

const PlannedPackageWire = PlannedPackage.extend({ package: PackageWire, amount: WireAmount });
export type PlannedPackageWire = z.infer<typeof PlannedPackageWire>;
const CookStockPlanWire = CookStockPlan.extend({
  packages: z.array(PlannedPackageWire),
  shortfalls: z.array(CookStockPlan.shape.shortfalls.element.extend({ amount: WireAmount })),
});
export type CookStockPlanWire = z.infer<typeof CookStockPlanWire>;
const RowWire = MealPlan.shape.rows.element;
const RowLineWire = RowWire.shape.fill.unwrap().extend({ amount: WireAmount });
export const MealPlanWire = MealPlan.extend({
  target_g: WireAmount.nullable(),
  finished: FinishedWeightWire,
  rows: z.array(RowWire.extend({ amount: WireAmount, optional_amount: WireAmount, fill: RowLineWire.nullable(), choices: z.array(RowLineWire) })),
  held: z.array(MealPlan.shape.held.element.extend({ amount: WireAmount })),
  stock: CookStockPlanWire.nullable(),
});
export type MealPlanWire = z.infer<typeof MealPlanWire>;
export const CookPlanWire = MealPlanWire.extend({ recipe_id: CookPlan.shape.recipe_id });
export type CookPlanWire = z.infer<typeof CookPlanWire>;

export function cookToWire(cook: CookRecord): CookWire {
  return { ...cook, batch_g: toNumber(cook.batch_g) };
}

export function cookPlanToWire(plan: CookPlan): CookPlanWire {
  return { recipe_id: plan.recipe_id, ...mealPlanToWire(plan) };
}

export function mealPlanToWire(plan: MealPlan): MealPlanWire {
  const { stock } = plan;
  return {
    ...plan,
    target_g: plan.target_g === null ? null : toNumber(plan.target_g),
    finished: finishedToWire(plan.finished),
    rows: plan.rows.map((row) => ({
      ...row,
      amount: toNumber(row.amount),
      optional_amount: toNumber(row.optional_amount),
      fill: row.fill === null ? null : { ...row.fill, amount: toNumber(row.fill.amount) },
      choices: row.choices.map((choice) => ({ ...choice, amount: toNumber(choice.amount) })),
    })),
    held: plan.held.map((held) => ({ ...held, amount: toNumber(held.amount) })),
    stock:
      stock === null
        ? null
        : {
            ...stock,
            packages: stock.packages.map((entry) => ({ ...entry, package: { ...entry.package, size: toNumber(entry.package.size), remaining: toNumber(entry.package.remaining) }, amount: toNumber(entry.amount) })),
            shortfalls: stock.shortfalls.map((short) => ({ ...short, amount: toNumber(short.amount) })),
          },
  };
}

const BowlChoiceWire = BowlPartView.shape.choices.element.extend({ need: WireAmount, in_stock: WireAmount.nullable(), left: WireAmount.nullable() });
export const FilledTemplateWire = FilledTemplate.extend({ parts: z.array(BowlPartView.extend({ choices: z.array(BowlChoiceWire) })) });
export type FilledTemplateWire = z.infer<typeof FilledTemplateWire>;

export function filledTemplateToWire(filled: FilledTemplate): FilledTemplateWire {
  return {
    ...filled,
    parts: filled.parts.map((part) => ({
      ...part,
      choices: part.choices.map((choice) => ({ ...choice, need: toNumber(choice.need), in_stock: choice.in_stock === null ? null : toNumber(choice.in_stock), left: choice.left === null ? null : toNumber(choice.left) })),
    })),
  };
}

const TemplateFoodStockWire = TemplateFoodStock.extend({
  need: WireAmount,
  in_stock: WireAmount.nullable(),
  frozen: WireAmount,
  expired: TemplateFoodStock.shape.expired.unwrap().extend({ amount: WireAmount }).nullable(),
});
export const TemplateStockWire = TemplateStock.extend({ parts: z.array(TemplateStock.shape.parts.element.extend({ foods: z.array(TemplateFoodStockWire) })) });
export type TemplateStockWire = z.infer<typeof TemplateStockWire>;

export function templateStockToWire(stock: TemplateStock): TemplateStockWire {
  return {
    ...stock,
    parts: stock.parts.map((part) => ({
      ...part,
      foods: part.foods.map((food) => ({
        ...food,
        need: toNumber(food.need),
        in_stock: food.in_stock === null ? null : toNumber(food.in_stock),
        frozen: toNumber(food.frozen),
        expired: food.expired === null ? null : { ...food.expired, amount: toNumber(food.expired.amount) },
      })),
    })),
  };
}
