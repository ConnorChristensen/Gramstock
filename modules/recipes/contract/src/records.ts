// The recipes tables as Zod schemas (docs/features/e-recipes-and-nutrition/erd.md): what a storage adapter keeps
// and what the module reads back. Fields are snake_case as in the ERD, which is also how they travel as JSON.
// Only what is built so far: no description, images, times, tags, containers, spoons, named
// portions or "to taste" yet, and a cook has no plan entry. Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { FoodName } from "@gramstock/catalog-contract/records";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { MAX_AMOUNT } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, PersonId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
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

/** E1: what kind of dish a recipe or template is, which the list shows and filters by. */
export const RecipeType = z.enum(["main", "side", "snack", "ingredient"]);
export type RecipeType = z.infer<typeof RecipeType>;

/** E9b, K7: the unit a line's original measure is in. A volume in another unit (fluid ounces, pints) is stored in ml. */
export const OriginalUnit = z.enum(["cup", "tsp", "tbsp", "oz", "piece", "g", "ml"]);
export type OriginalUnit = z.infer<typeof OriginalUnit>;

/** recipes_recipe */
export const RecipeRecord = z.object({
  id: RecipeId,
  /** The dish: a `prepared` product of the catalog, one per recipe. */
  output_food_id: FoodId,
  /** F14: set on the recipe made for one meal from a template. It isn't listed, and is deleted with its meal. */
  from_template_id: RecipeTemplateId.nullable(),
  /** F15: true on the recipe of a meal logged by name, which isn't listed either and is deleted with its meal. */
  of_meal: z.boolean(),
  name: RecipeName,
  /** Null until it is first saved with one: a pasted recipe, the recipe of a meal (F14), or one from before types. */
  type: RecipeType.nullable(),
  /** E3: the finished weight is always the sum of the ingredients. */
  no_cooking: z.boolean(),
  /** E2: what the household weighed, or null while it is estimated from the ingredients. */
  finished_weight_g: Grams.nullable(),
  finished_weight_set_at: Timestamp.nullable(),
  /** E9a: the two boxes of a pasted recipe, byte for byte; never changed. Null for a recipe typed here. */
  original_ingredients: z.string().nullable(),
  original_steps: z.string().nullable(),
  /** E9a: true while a line of a pasted recipe lacks a food or an amount. Such a recipe can't be cooked. */
  unconverted: z.boolean(),
  /** K7: the text AI was given, never changed. Null for a recipe not imported with AI. */
  original_text: z.string().nullable(),
  /** K7: the link AI was given, never changed. Null for a recipe not imported from one. */
  original_url: z.string().nullable(),
  /** K7: AI converted it and nobody has checked its measurements (E9c). Never true together with `unconverted`. */
  unverified: z.boolean(),
  /** Set when deleted (ERD rule 6.3): the recipe stays readable but leaves the list. */
  archived_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type RecipeRecord = z.infer<typeof RecipeRecord>;

/** E1: the longest a timer can run, and the most one step has. */
export const MAX_TIMER_SECONDS = 7 * 24 * 60 * 60;
export const MAX_TIMERS_PER_STEP = 20;

export const TimerName = typedText(100).brand<"TimerName">();
export type TimerName = z.infer<typeof TimerName>;

/** E1: a named timer of a step, started from cook mode (E11). */
export const StepTimer = z.object({ name: TimerName, seconds: z.int().min(1).max(MAX_TIMER_SECONDS) });
export type StepTimer = z.infer<typeof StepTimer>;

/** recipes_step */
export const StepRecord = z.object({
  id: RecipeStepId,
  recipe_id: RecipeId,
  /** From 0, within the recipe. */
  position: z.int().min(0),
  text: StepText,
  /** E9a, K7: the paragraph or line it was pasted or imported as. */
  original_text: z.string().nullable(),
  timers: z.array(StepTimer).max(MAX_TIMERS_PER_STEP),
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
  /** A product, a category, or another recipe's dish (E1, E5). Null only on a pasted line no food was found for (E9a). */
  food_id: FoodId.nullable(),
  /** In the food's measure: grams when the food is in g, millilitres when in ml. Null only while the recipe is `unconverted` (E9a). */
  amount: z.union([Grams, Millilitres]).nullable(),
  /** Doesn't count for cookable now (E8). */
  optional: z.boolean(),
  note: IngredientNote.nullable(),
  /** E9a, K7: the line as pasted or imported. */
  original_text: z.string().nullable(),
  /** K7: the number and unit of that line, from which a typed weight gives a density (E9c). Null where it has none. */
  original_amount: z.number().positive().nullable(),
  original_unit: OriginalUnit.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type IngredientRecord = z.infer<typeof IngredientRecord>;

/** A template's name (E12). It has no dish, but it is listed among the recipes, so it has their limits. */
export const TemplateName = FoodName;
export type TemplateName = FoodName;

/** The name of a part of several foods, such as "Garnish". */
export const TemplatePartName = typedText(100).brand<"TemplatePartName">();
export type TemplatePartName = z.infer<typeof TemplatePartName>;

/**
 * Where one person's portion of a food starts, in the unit of whichever food is picked: 30 is 30 g of one and
 * 30 ml of another. So it is a plain whole number, not `Grams` or `Millilitres` in thousandths.
 */
export const AmountEach = z.int().min(1).max(MAX_AMOUNT).brand<"AmountEach">();
export type AmountEach = z.infer<typeof AmountEach>;

/** recipes_template */
export const TemplateRecord = z.object({
  id: RecipeTemplateId,
  name: TemplateName,
  /** Null for one from before types, until its next save. */
  type: RecipeType.nullable(),
  /** Set when deleted (ERD rule 6.3): the template stays readable but leaves the list. */
  archived_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type TemplateRecord = z.infer<typeof TemplateRecord>;

/** recipes_template_part: what the screens call a group. */
export const TemplatePartRecord = z.object({
  id: RecipeTemplatePartId,
  template_id: RecipeTemplateId,
  /** From 0, within the template. */
  position: z.int().min(0),
  /** Required on a save; null only on a part saved before every part had a name, which shows its first row's food. */
  name: TemplatePartName.nullable(),
  /** The fewest of its foods a bowl must have; 0 makes the part optional. */
  min_count: z.int().min(0),
  /** The most one bowl takes, of what is in the house. It may be more than the part allows. */
  max_count: z.int().min(1).nullable(),
  /** What to do with it. It becomes a step of the meal's recipe (F14), so it has a step's limit. */
  instructions: StepText.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type TemplatePartRecord = z.infer<typeof TemplatePartRecord>;

/** recipes_template_row: a category, product or recipe in a part, once per part. */
export const TemplateRowRecord = z.object({
  part_id: RecipeTemplatePartId,
  /** A product, a category, or a recipe's dish (E5). */
  food_id: FoodId,
  /** From 0, within the part. */
  position: z.int().min(0),
  /** Of each food the row allows. */
  amount_each: AmountEach,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type TemplateRowRecord = z.infer<typeof TemplateRowRecord>;

/** recipes_template_choice: a food ticked in a category's row, once per part. */
export const TemplateChoiceRecord = z.object({
  part_id: RecipeTemplatePartId,
  food_id: FoodId,
  /** The food of the row it is ticked in. */
  row_food_id: FoodId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type TemplateChoiceRecord = z.infer<typeof TemplateChoiceRecord>;

/** What a part's rows allow: each row's ticks, or the row's own food where it has none, with the row's amount. */
export function allowedFoods(rows: readonly { food_id: FoodId; amount_each: AmountEach; ticked: readonly FoodId[] }[]): { food_id: FoodId; amount_each: AmountEach }[] {
  return rows.flatMap(({ food_id, amount_each, ticked }) => (ticked.length === 0 ? [food_id] : ticked).map((id) => ({ food_id: id, amount_each })));
}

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
