import { Measure } from "@gramstock/shared/amounts/shared";
// The nutrition tables as Zod schemas (B ERD, I ERD): what a storage adapter keeps and what the module reads back. Every
// row has created_at / updated_at (ERD rule 6.4). A nutrient that is unknown has no value row, never a 0 (E6).
import { z } from "zod";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { Grams } from "@gramstock/shared/amounts/gram";
import { CookId, FoodId, PersonId, PlanEntryId, SnapshotDishId, TargetId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { FoodGroupCode, LimitUnit } from "./limits.ts";
import { Per100, PerDay } from "./nutrients.ts";
import { Spread } from "./values.ts";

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
  /** What `per_100` is per 100 of, when that isn't the food's own measure: converted on each read (B8a). */
  per_measure: Measure.nullable().default(null),
  source: FoodValueSource,
  is_estimate: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type FoodValueRecord = z.infer<typeof FoodValueRecord>;

/**
 * What kept values rest on (F11), of a cooked batch or a saved day's dish. `missing` names, per nutrient, the foods with
 * no value for it.
 */
const basis = {
  weight_estimated: z.boolean(),
  generic: z.array(FoodId),
  spreads: z.array(z.object({ food_id: FoodId, adds: Spread })),
  assumed_density: z.array(FoodId),
  excluded_to_taste: z.array(FoodId),
  missing: z.partialRecord(NutrientCode, z.array(FoodId).min(1)),
  /** The foods that leave the fruit and vegetables unknown or known in part. */
  group_missing: z.array(FoodId),
  /** The foods counted as fruit and vegetables on an unconfirmed guess. */
  guessed: z.array(FoodId),
};

/** nutrition_cook: what a cooked batch's values rest on (E4, D12). */
export const CookRecord = z.object({ cook_id: CookId, ...basis, created_at: Timestamp, updated_at: Timestamp });
export type CookRecord = z.infer<typeof CookRecord>;

/** nutrition_cook_value: per 100 g of the finished dish. No row for a nutrient of which nothing is known. */
export const CookValueRecord = z.object({
  cook_id: CookId,
  nutrient_code: NutrientCode,
  min: Per100,
  avg: Per100,
  max: Per100,
  /** The known part only. */
  partial: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type CookValueRecord = z.infer<typeof CookValueRecord>;

/**
 * nutrition_cook_group: a batch's grams of a food group per 100 g of finished dish. A batch with no row and no
 * `group_missing` was cooked before they were kept. `partial`: the known part only.
 */
export const CookGroupRecord = z.object({
  cook_id: CookId,
  food_group_id: FoodGroupCode,
  min: Per100,
  avg: Per100,
  max: Per100,
  partial: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type CookGroupRecord = z.infer<typeof CookGroupRecord>;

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

/** Whether the built-in guideline filled a row in, or the person set it (I2). */
export const TargetOrigin = z.enum(["guideline", "manual"]);
export type TargetOrigin = z.infer<typeof TargetOrigin>;

/**
 * nutrition_target: what a person's target, minimum or limit is from `valid_from` on, about a nutrient or a food group,
 * never both. A change adds a row, so a past day keeps what it had; an `amount` of null is none from that day.
 */
export const TargetRecord = z
  .object({
    id: TargetId,
    person_id: PersonId,
    nutrient_code: NutrientCode.nullable(),
    food_group_code: FoodGroupCode.nullable(),
    kind: TargetKind,
    amount: PerDay.nullable(),
    unit: LimitUnit,
    origin: TargetOrigin,
    valid_from: LocalDate,
    created_at: Timestamp,
    updated_at: Timestamp,
  })
  .refine((row) => (row.nutrient_code === null) !== (row.food_group_code === null), { error: "nutrient_or_food_group" });
export type TargetRecord = z.infer<typeof TargetRecord>;

/**
 * nutrition_food_group_tag: what the household answered about a product or category. Without a row the categories above
 * it answer, else the match rules (I3). `in_group` false is a removed guess, which stays removed.
 */
export const GroupTagRecord = z.object({
  food_id: FoodId,
  food_group_code: FoodGroupCode,
  in_group: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type GroupTagRecord = z.infer<typeof GroupTagRecord>;

/** nutrition_household_settings: the instance's one household has one row. */
export const NutritionHouseholdRecord = z.object({
  /** F10: the day saving past days was first installed. Set once. */
  saving_since: LocalDate,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type NutritionHouseholdRecord = z.infer<typeof NutritionHouseholdRecord>;

/** nutrition_snapshot_day: a day that has ended and was saved (F10). `created_at` is when. */
export const SnapshotDayRecord = z.object({
  date: LocalDate,
  /** The built-in guideline's version in force then. */
  guideline_version: z.string(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SnapshotDayRecord = z.infer<typeof SnapshotDayRecord>;

/** nutrition_snapshot_person: someone with nutrition on when the day was saved, and what they skipped of it (F2a). */
export const SnapshotPersonRecord = z.object({
  date: LocalDate,
  person_id: PersonId,
  /** 0 to 1, as their meal shares were that day. */
  skipped_share: z.number().min(0).max(1),
  skipped_meals: z.int().nonnegative(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SnapshotPersonRecord = z.infer<typeof SnapshotPersonRecord>;

/**
 * nutrition_snapshot_dish: a meal of a saved day. `label` is what it was called, and `names` what each food named here
 * was called, so that history is shown as it was.
 */
export const SnapshotDishRecord = z.object({
  id: SnapshotDishId,
  date: LocalDate,
  plan_entry_id: PlanEntryId,
  label: z.string(),
  /** The dish of its recipe, or the food eaten. */
  food_id: FoodId,
  ...basis,
  names: z.array(z.object({ food_id: FoodId, name: z.string() })),
  /** F10a: added after the day was saved, and valued then. */
  added_later: z.boolean().default(false),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SnapshotDishRecord = z.infer<typeof SnapshotDishRecord>;

/** nutrition_snapshot_value: per 100 g of the dish. No row for a nutrient of which nothing was known. */
export const SnapshotValueRecord = CookValueRecord.omit({ cook_id: true }).extend({ dish_id: SnapshotDishId });
export type SnapshotValueRecord = z.infer<typeof SnapshotValueRecord>;

/** nutrition_snapshot_group: the dish's grams of a food group per 100 g. */
export const SnapshotGroupRecord = CookGroupRecord.omit({ cook_id: true }).extend({ dish_id: SnapshotDishId });
export type SnapshotGroupRecord = z.infer<typeof SnapshotGroupRecord>;

/** nutrition_snapshot_eaten: what someone with nutrition on ate of the dish. */
export const SnapshotEatenRecord = z.object({
  dish_id: SnapshotDishId,
  person_id: PersonId,
  grams: Grams,
  /** F11. */
  plate_weighed: z.boolean().default(false),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SnapshotEatenRecord = z.infer<typeof SnapshotEatenRecord>;
