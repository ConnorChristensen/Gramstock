// What the operations take and answer. A value here is a plain number per 100 g or ml in the nutrient's unit, with at most
// three decimals; a nutrient that is left out is unknown (E6).
import { z } from "zod";
import { Measure } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Per100 } from "./nutrients.ts";
import { EnergyUnit, FoodValueSource } from "./records.ts";
import { Accuracy, NutrientValue, NutrientValues } from "./values.ts";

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

export const GetFoodNutritionInput = z.object({ food_id: FoodId });
export type GetFoodNutritionInput = z.input<typeof GetFoodNutritionInput>;

/** B5a: which products a nutrient's range covers. `none`: no product inside has the nutrient. */
export const RangeSource = z.enum(["in_stock", "all", "none"]);
export type RangeSource = z.infer<typeof RangeSource>;

/** A product that a category's range leaves out, wholly or for some nutrients. */
export const LeftOut = z.discriminatedUnion("reason", [
  z.object({ reason: z.literal("no_value"), food_id: FoodId, codes: z.array(NutrientCode).min(1) }),
  /** Measured the other way from the category, with no density to convert by. */
  z.object({ reason: z.literal("no_density"), food_id: FoodId }),
]);
export type LeftOut = z.infer<typeof LeftOut>;

/** Where a food's figures come from. */
export const NutritionBasis = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product") }),
  z.object({
    kind: z.literal("category"),
    sources: z.record(NutrientCode, RangeSource),
    /** The products inside, at any depth, archived ones left out; how many of them are in stock. Null without the stock module. */
    listed: z.int().nonnegative(),
    in_stock: z.int().nonnegative().nullable(),
    /** The products behind at least one range, each with its energy per 100 of the category's measure. */
    used: z.array(z.object({ food_id: FoodId, in_stock: z.boolean(), energy: NutrientValue })),
    /** Among the products in stock, or among all when none is. */
    left_out: z.array(LeftOut),
  }),
  /** A recipe's dish: its values come from the recipe (E4). */
  z.object({ kind: z.literal("recipe") }),
]);
export type NutritionBasis = z.infer<typeof NutritionBasis>;

export const FoodNutrition = z.object({
  food_id: FoodId,
  /** The values are per 100 of this. */
  per: Measure,
  values: NutrientValues,
  basis: NutritionBasis,
  accuracy: Accuracy,
});
export type FoodNutrition = z.infer<typeof FoodNutrition>;

/** B11: a product with no value for some of the nutrients, in the order they are listed. */
export const Gap = z.object({ food_id: FoodId, missing: z.array(NutrientCode).min(1) });
export type Gap = z.infer<typeof Gap>;

export const Gaps = z.object({ gaps: z.array(Gap) });
export type Gaps = z.infer<typeof Gaps>;

/** Who in the household has nutrition on. */
export const Tracking = z.object({ person_ids: z.array(PersonId) });
export type Tracking = z.infer<typeof Tracking>;
