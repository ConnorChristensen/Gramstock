// The nutrition tables as Zod schemas (B ERD, I ERD): what a storage adapter keeps and what the module reads back. Every
// row has created_at / updated_at (ERD rule 6.4). A nutrient that is unknown has no value row, never a 0 (E6).
import { z } from "zod";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Per100 } from "./nutrients.ts";

/** Where a value came from. */
export const FoodValueSource = z.enum(["open_food_facts", "usda_fdc", "label", "manual"]);
export type FoodValueSource = z.infer<typeof FoodValueSource>;

export const EnergyUnit = z.enum(["kcal", "kJ"]);
export type EnergyUnit = z.infer<typeof EnergyUnit>;

/** nutrition_food: one row per food whose values were ever set; its `updated_at` is the version of them all. */
export const FoodRecord = z.object({ food_id: FoodId, created_at: Timestamp, updated_at: Timestamp });
export type FoodRecord = z.infer<typeof FoodRecord>;

/** nutrition_food_value */
export const FoodValueRecord = z.object({
  food_id: FoodId,
  nutrient_code: NutrientCode,
  per_100: Per100,
  source: FoodValueSource,
  is_estimate: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type FoodValueRecord = z.infer<typeof FoodValueRecord>;

/** nutrition_person_settings */
export const PersonSettingsRecord = z.object({
  person_id: PersonId,
  tracking: z.boolean(),
  /** The household's day tracking was last turned on; null while it is off. */
  tracking_since: LocalDate.nullable(),
  /** Null: the usual unit of the household's country (L5). */
  energy_unit: EnergyUnit.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PersonSettingsRecord = z.infer<typeof PersonSettingsRecord>;
