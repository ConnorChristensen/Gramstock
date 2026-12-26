// What the operations take and answer. A value here is a plain number per 100 g or ml in the nutrient's unit, with at most
// three decimals; a nutrient that is left out is unknown (E6).
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Per100 } from "./nutrients.ts";
import { EnergyUnit, FoodValueSource } from "./records.ts";

export const SettingsView = z.object({
  tracking: z.boolean(),
  energy_unit: EnergyUnit,
  /** True while the person hasn't chosen: the unit is the usual one of the household's country (L5). */
  energy_unit_is_default: z.boolean(),
  /** Null before the person has saved anything. */
  updated_at: Timestamp.nullable(),
});
export type SettingsView = z.infer<typeof SettingsView>;

/** Only what is given changes. An `energy_unit` of null goes back to the usual one. */
export const UpdateSettingsInput = z.object({
  tracking: z.boolean().optional(),
  energy_unit: EnergyUnit.nullable().optional(),
  expected_updated_at: Timestamp.nullable(),
});
export type UpdateSettingsInput = z.input<typeof UpdateSettingsInput>;

export const GetFoodValuesInput = z.object({ food_id: FoodId });
export type GetFoodValuesInput = z.input<typeof GetFoodValuesInput>;

/** Replaces the food's values as a whole. */
export const SetFoodValuesInput = z.object({
  food_id: FoodId,
  values: z
    .array(z.object({ code: NutrientCode, per_100: z.number(), source: FoodValueSource }))
    .refine((values) => new Set(values.map((value) => value.code)).size === values.length, "repeated_nutrient"),
  /** Null when the food never had values. */
  expected_updated_at: Timestamp.nullable(),
});
export type SetFoodValuesInput = z.input<typeof SetFoodValuesInput>;

export const FoodValue = z.object({ code: NutrientCode, per_100: Per100, source: FoodValueSource });
export type FoodValue = z.infer<typeof FoodValue>;

export const FoodValues = z.object({
  food_id: FoodId,
  values: z.array(FoodValue),
  /** Null when the food never had values. */
  updated_at: Timestamp.nullable(),
});
export type FoodValues = z.infer<typeof FoodValues>;

/** B11: a product with no value for some of the nutrients, in the order they are listed. */
export const Gap = z.object({ food_id: FoodId, missing: z.array(NutrientCode).min(1) });
export type Gap = z.infer<typeof Gap>;

export const Gaps = z.object({ gaps: z.array(Gap) });
export type Gaps = z.infer<typeof Gaps>;

/** Who in the household has nutrition on. */
export const Tracking = z.object({ person_ids: z.array(PersonId) });
export type Tracking = z.infer<typeof Tracking>;
