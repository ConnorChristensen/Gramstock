// The nutrition tables as Zod schemas (B ERD, I ERD): what a storage adapter keeps and what the module reads back. Every
// row has created_at / updated_at (ERD rule 6.4). A nutrient that is unknown has no value row, never a 0 (E6).
import { z } from "zod";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId, TargetId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Per100, PerDay } from "./nutrients.ts";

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

/** How close to a target counts as on it and as close, in whole percent, until a person changes them (I1). */
export const DEFAULT_ON_TARGET_PERCENT = 10;
export const DEFAULT_CLOSE_PERCENT = 20;

/** nutrition_person_settings */
export const PersonSettingsRecord = z.object({
  person_id: PersonId,
  tracking: z.boolean(),
  /** The household's day tracking was last turned on; null while it is off. */
  tracking_since: LocalDate.nullable(),
  /** Null: the usual unit of the household's country (L5). */
  energy_unit: EnergyUnit.nullable(),
  /** I1: 1 to 99. */
  on_target_percent: z.int().min(1).max(99),
  /** I1: more than `on_target_percent`, up to 99. */
  close_percent: z.int().min(1).max(99),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PersonSettingsRecord = z.infer<typeof PersonSettingsRecord>;

/** What a target asks: to aim for, to reach at least, or to stay under. */
export const TargetKind = z.enum(["target", "min", "max"]);
export type TargetKind = z.infer<typeof TargetKind>;

/**
 * nutrition_target: what a person's target is from `valid_from` on. A change adds a row, so a past day keeps the
 * target it had; an `amount` of null is no target from that day.
 */
export const TargetRecord = z.object({
  id: TargetId,
  person_id: PersonId,
  nutrient_code: NutrientCode,
  kind: TargetKind,
  amount: PerDay.nullable(),
  valid_from: LocalDate,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type TargetRecord = z.infer<typeof TargetRecord>;
