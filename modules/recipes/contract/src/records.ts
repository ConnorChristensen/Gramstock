// The recipes tables as Zod schemas (docs/features/e-recipes-and-nutrition/erd.md): what a storage adapter keeps
// and what the module reads back. Fields are snake_case as in the ERD, which is also how they travel as JSON.
// Only what the first build needs: no description, images, times, tags, templates, containers, spoons, named
// portions or "to taste" yet, and a cook has no plan entry. Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { FoodName } from "@gramstock/catalog-contract/records";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, PersonId, RecipeId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { normalizeText } from "@gramstock/shared/text";

/** A recipe's name is its dish's name in the food list, so it has a food name's limits. */
export const RecipeName = FoodName;
export type RecipeName = FoodName;

/** Text as typed: NFC, surrounding space removed, any script (L13). */
function typedText(longest: number) {
  return z
    .string()
    .transform((text) => normalizeText(text).trim())
    .pipe(z.string().min(1).max(longest));
}

/** What to do in one step. */
export const StepText = typedText(4000).brand<"StepText">();
export type StepText = z.infer<typeof StepText>;

/** A note on one ingredient, such as "finely chopped". */
export const IngredientNote = typedText(200).brand<"IngredientNote">();
export type IngredientNote = z.infer<typeof IngredientNote>;

/** recipes_recipe */
export const RecipeRecord = z.object({
  id: RecipeId,
  /** The dish: a `prepared` product of the catalog, one per recipe. */
  output_food_id: FoodId,
  name: RecipeName,
  /** E3: the finished weight is always the sum of the ingredients. */
  no_cooking: z.boolean(),
  /** E2: what the household weighed, or null while it is estimated from the ingredients. */
  finished_weight_g: Grams.nullable(),
  finished_weight_set_at: Timestamp.nullable(),
  /** Set when deleted (ERD rule 6.3): the recipe stays readable but leaves the list. */
  archived_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type RecipeRecord = z.infer<typeof RecipeRecord>;

/** recipes_step */
export const StepRecord = z.object({
  id: RecipeStepId,
  recipe_id: RecipeId,
  /** From 0, within the recipe. */
  position: z.int().min(0),
  text: StepText,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type StepRecord = z.infer<typeof StepRecord>;

/** recipes_ingredient */
export const IngredientRecord = z.object({
  id: RecipeIngredientId,
  recipe_id: RecipeId,
  step_id: RecipeStepId,
  /** From 0, within the step. */
  position: z.int().min(0),
  /** A product, a category, or another recipe's dish (E1, E5). */
  food_id: FoodId,
  /** In the food's measure: grams when the food is in g, millilitres when in ml. */
  amount: z.union([Grams, Millilitres]),
  /** Doesn't count for cookable now (E8). */
  optional: z.boolean(),
  note: IngredientNote.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type IngredientRecord = z.infer<typeof IngredientRecord>;

/** recipes_cook: a batch made. What it took from stock and its leftovers are stock's, marked with its ID. */
export const CookRecord = z.object({
  id: CookId,
  recipe_id: RecipeId,
  cooked_at: Timestamp,
  person_id: PersonId.nullable(),
  /** How much was made. */
  batch_g: Grams,
  /** Set when the cook is undone (F8a): it stays, and no longer counts as cooked. */
  undone_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type CookRecord = z.infer<typeof CookRecord>;
