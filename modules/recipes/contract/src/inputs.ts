// What callers send the recipes module and what it returns, as Zod schemas. The module parses every input with
// these before using it. Amounts are plain numbers in g or ml with at most 3 decimals (ERD section 9); the
// module turns them into thousandths and refuses anything else.
import { z } from "zod";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { IngredientNote, IngredientRecord, RecipeName, RecipeRecord, StepRecord, StepText } from "./records.ts";

/** One step as sent. Its position is its place in the list. */
export const StepInput = z.object({ id: RecipeStepId, text: StepText });
export type StepInput = z.input<typeof StepInput>;

/** One ingredient as sent. It names its step, and its position in the step follows the order sent. */
export const IngredientInput = z.object({
  id: RecipeIngredientId,
  step_id: RecipeStepId,
  food_id: FoodId,
  /** Above 0, in the food's measure. */
  amount: z.number(),
  optional: z.boolean().default(false),
  note: IngredientNote.nullable().default(null),
});
export type IngredientInput = z.input<typeof IngredientInput>;

/** A recipe is saved whole, steps and ingredients included. */
const contents = {
  name: RecipeName,
  no_cooking: z.boolean().default(false),
  /** In grams, above 0; null to estimate it from the ingredients (E3). */
  finished_weight_g: z.number().nullable().default(null),
  steps: z.array(StepInput).max(200),
  ingredients: z.array(IngredientInput).max(500),
};

/** E1. The caller chooses every ID, so sending the same request twice changes nothing (ERD rule 6.8). */
export const CreateRecipeInput = z.object({
  id: RecipeId,
  /** The ID the dish gets in the food list. */
  output_food_id: FoodId,
  ...contents,
});
export type CreateRecipeInput = z.input<typeof CreateRecipeInput>;
export type CreateRecipeCommand = z.output<typeof CreateRecipeInput>;

export const UpdateRecipeInput = z.object({
  id: RecipeId,
  /** The `updated_at` the caller read; refused with `changed_since_read` if the recipe has changed since. */
  expected_updated_at: Timestamp,
  ...contents,
});
export type UpdateRecipeInput = z.input<typeof UpdateRecipeInput>;
export type UpdateRecipeCommand = z.output<typeof UpdateRecipeInput>;

export const RecipeIdInput = z.object({ id: RecipeId });
export type RecipeIdInput = z.input<typeof RecipeIdInput>;

export const OutputFoodInput = z.object({ food_id: FoodId });
export type OutputFoodInput = z.input<typeof OutputFoodInput>;

/** E7: "make about 1.5 kg". */
export const ScaleRecipeInput = z.object({
  id: RecipeId,
  /** The finished weight to make, in grams, above 0. */
  target_g: z.number(),
});
export type ScaleRecipeInput = z.input<typeof ScaleRecipeInput>;

/** E5: one link of a loop: this recipe uses `food_id` (a dish, or a category holding one), which leads to the next link's recipe. */
export const LoopLink = z.object({ recipe_id: RecipeId, food_id: FoodId });
export type LoopLink = z.infer<typeof LoopLink>;

/** A loop: the last link leads back to the first. */
export const LoopPath = z.array(LoopLink).min(1);
export type LoopPath = z.infer<typeof LoopPath>;

/** E2, E3: what a batch weighs when made as written. */
export const FinishedWeight = z.object({
  /** Null when there is nothing to tell it from: no weighed weight and no ingredients. */
  weight_g: Grams.nullable(),
  /** True while it is the ingredient sum standing in for a weighing. A "no cooking" recipe's sum is its weight. */
  estimated: z.boolean(),
});
export type FinishedWeight = z.infer<typeof FinishedWeight>;

/** One recipe in full. */
export const RecipeView = z.object({
  recipe: RecipeRecord,
  steps: z.array(StepRecord),
  /** In step order, then in order within the step (E1). */
  ingredients: z.array(IngredientRecord),
  finished: FinishedWeight,
  /** E5: the loop this recipe is in or leads into; while there is one it can't be calculated, planned or cooked. */
  loop: LoopPath.nullable(),
});
export type RecipeView = z.infer<typeof RecipeView>;

/** A recipe in the list. */
export const RecipeSummary = z.object({
  recipe: RecipeRecord,
  finished: FinishedWeight,
  loop: LoopPath.nullable(),
  /** The foods of its ingredients, each once, so a screen can search by ingredient. */
  food_ids: z.array(FoodId),
});
export type RecipeSummary = z.infer<typeof RecipeSummary>;

/** E7: the ingredients' amounts for a batch of `target_g`. */
export const ScaledRecipe = z.object({
  recipe_id: RecipeId,
  target_g: Grams,
  /** The ingredients of the recipe with each amount scaled, rounded to the nearest thousandth. */
  ingredients: z.array(IngredientRecord),
});
export type ScaledRecipe = z.infer<typeof ScaledRecipe>;

/** E8: whether one recipe can be cooked from what is in stock, for a batch of its finished weight. */
export const RecipeCookability = z.object({
  recipe_id: RecipeId,
  /**
   * The foods there isn't enough of, in the order the recipe uses them; none means cookable now. Null when
   * that can't be said: the recipe is in a loop, or has no ingredients.
   */
  missing: z.array(FoodId).nullable(),
});
export type RecipeCookability = z.infer<typeof RecipeCookability>;

export const CheckStockInput = z.object({
  id: RecipeId,
  /** The finished weight to make, in grams, above 0; null for the recipe's own. */
  target_g: z.number().nullable().default(null),
});
export type CheckStockInput = z.input<typeof CheckStockInput>;

const amount = z.union([Grams, Millilitres]);

/** E8: what stock has for one ingredient line. Amounts are in the food's measure. */
export const LineStock = z.discriminatedUnion("status", [
  /** B9a: never kept in stock, so always there. */
  z.object({ status: z.literal("not_stocked"), ingredient_id: RecipeIngredientId }),
  z.object({
    status: z.literal("stocked"),
    ingredient_id: RecipeIngredientId,
    /** Everything in stock of the food. */
    in_stock: amount,
    /** The part of it in frozen packages. */
    frozen: amount,
    /** What the batch needs of the food, over every line and level; for an optional line, the line's own amount. */
    need: amount,
    /** How much of `need` stock covers, once a product has had its share before a category holding it. */
    have: amount,
    /** E5: set when the food is a dish there isn't enough of, and the rest is counted through its ingredients: those of them that are missing. */
    made_from: z.object({ missing: z.array(FoodId) }).nullable(),
  }),
]);
export type LineStock = z.infer<typeof LineStock>;

/** E8: a batch of one recipe against stock. */
export const StockCheck = z.object({
  recipe_id: RecipeId,
  /** One per ingredient, in the recipe's order. */
  lines: z.array(LineStock),
  /** As in `RecipeCookability`: none means cookable now. */
  missing: z.array(FoodId),
});
export type StockCheck = z.infer<typeof StockCheck>;
