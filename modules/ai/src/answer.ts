// K7: checking what a provider read. Every step and category number must exist, every amount be above 0 and every
// text fit, or none of the answer is used: nothing is repaired or guessed.
import { z } from "zod";
import { FoodName } from "@gramstock/catalog-contract/records";
import { MAX_PASTE } from "@gramstock/recipes-contract/inputs";
import { IngredientNote, OriginalUnit, RecipeName, RecipeType, StepText } from "@gramstock/recipes-contract/records";
import { MAX_AMOUNT, Measure } from "@gramstock/shared/amounts/shared";

/** A weight or volume, to thousandths, above 0. */
const amount = z
  .number()
  .max(MAX_AMOUNT)
  .transform((value) => Math.round(value * 1000) / 1000)
  .pipe(z.number().positive());

const Ingredient = z
  .object({
    step: z.int().min(1),
    original: z.string().trim().min(1).max(4000),
    original_amount: z.number().positive().nullable(),
    original_unit: OriginalUnit.nullable(),
    amount,
    category: z.int().min(1).nullable(),
    new_category: z.object({ name: FoodName, unit: Measure }).nullable(),
    note: z.union([z.literal("").transform(() => null), IngredientNote]).nullable(),
    optional: z.boolean(),
  })
  .refine((line) => (line.category === null) !== (line.new_category === null))
  .refine((line) => (line.original_amount === null) === (line.original_unit === null));

const Recipe = z.object({
  name: RecipeName,
  type: RecipeType,
  no_cooking: z.boolean(),
  finished_weight_g: amount.nullable(),
  steps: z.array(z.object({ text: StepText, original: z.string().max(MAX_PASTE) })).max(200),
  ingredients: z.array(Ingredient).max(500),
});
export type ReadRecipe = z.output<typeof Recipe>;

/** The recipe, `"none"` where no ingredients or steps were found, or null when the answer isn't as asked. */
export function checkAnswer(answer: unknown, categories: number): ReadRecipe | "none" | null {
  if (answer === null) {
    return "none";
  }
  const parsed = Recipe.safeParse(answer);
  if (!parsed.success) {
    return null;
  }
  const recipe = parsed.data;
  if (recipe.steps.length === 0 || recipe.ingredients.length === 0) {
    return "none";
  }
  return recipe.ingredients.every((line) => line.step <= recipe.steps.length && (line.category ?? 0) <= categories) ? recipe : null;
}
