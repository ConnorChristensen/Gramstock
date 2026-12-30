// The inputs and answers of the ai operations (docs/features/k-ai-helpers/prd.md). Fields are snake_case, as in the ERD.
import { z } from "zod";
import { FoodName } from "@gramstock/catalog-contract/records";
import { MAX_PASTE, RecipeLink } from "@gramstock/recipes-contract/inputs";
import { IngredientNote, OriginalUnit, RecipeName, RecipeType, StepText } from "@gramstock/recipes-contract/records";
import { Measure } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId } from "@gramstock/shared/ids";

/** Who the host has set up to answer. */
export const ProviderInfo = z.object({ name: z.string(), model: z.string() });
export type ProviderInfo = z.infer<typeof ProviderInfo>;

export const SettingsView = z.object({
  /** Off until the household turns it on. */
  enabled: z.boolean(),
  /** Null when the host has no provider set up. */
  provider: ProviderInfo.nullable(),
  /** Null while nothing was ever saved. */
  updated_at: Timestamp.nullable(),
});
export type SettingsView = z.infer<typeof SettingsView>;

export const UpdateSettingsInput = z.object({
  enabled: z.boolean(),
  /** The `updated_at` read, null if none was (ERD rule 6.12). */
  expected_updated_at: Timestamp.nullable(),
});
export type UpdateSettingsInput = z.input<typeof UpdateSettingsInput>;

/** K7: what to read a recipe from. */
export const ImportRecipeWithAiInput = z.union([z.strictObject({ text: z.string().max(MAX_PASTE).regex(/\S/u) }), z.strictObject({ url: RecipeLink })]);
export type ImportRecipeWithAiInput = z.input<typeof ImportRecipeWithAiInput>;

/** K7: one ingredient as the form is filled in with it. */
export const ImportedIngredient = z.object({
  /** The place of its step in `steps`, from 0. */
  step: z.int(),
  /** A food the household has, or a category that saving the recipe creates. */
  food: z.discriminatedUnion("kind", [z.object({ kind: z.literal("existing"), food_id: FoodId }), z.object({ kind: z.literal("new"), name: FoodName, measure: Measure })]),
  /** In the food's measure. Null when the food is measured in the other unit than the amount was worked out in. */
  amount: z.number().nullable(),
  /** The line as the text has it. */
  original: z.string(),
  original_amount: z.number().nullable(),
  original_unit: OriginalUnit.nullable(),
  note: IngredientNote.nullable(),
  optional: z.boolean(),
});
export type ImportedIngredient = z.infer<typeof ImportedIngredient>;

/** K7: a recipe read and converted, to fill in the form with. Nothing of it is stored until the person saves. */
export const RecipeImport = z.object({
  name: RecipeName,
  type: RecipeType,
  no_cooking: z.boolean(),
  /** Only when the text gives one. */
  finished_weight_g: z.number().nullable(),
  /** `original` is the step as the text has it, null where nothing was changed. */
  steps: z.array(z.object({ text: StepText, original: z.string().nullable() })),
  ingredients: z.array(ImportedIngredient),
});
export type RecipeImport = z.infer<typeof RecipeImport>;
