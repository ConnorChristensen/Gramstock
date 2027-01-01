// What the operations take and answer. A value here is a plain number per 100 g or ml in the nutrient's unit, with at most
// three decimals; a nutrient that is left out is unknown (E6).
import { z } from "zod";
import { Measure } from "@gramstock/shared/amounts/shared";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, PersonId, PlanEntryId, RecipeId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { LimitCode, LIMITS } from "./limits.ts";
import { Per100, TargetNutrient } from "./nutrients.ts";
import { EnergyUnit, FoodValueSource, TargetKind } from "./records.ts";
import { Accuracy, KeptNutrientValue, Mark, NutrientValue, NutrientValues, Spread, ValueRange } from "./values.ts";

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

/** `on` is the day the targets are asked for; null for the household's today. */
export const GetTargetsInput = z.object({ person_id: PersonId, on: LocalDate.nullable().default(null) });
export type GetTargetsInput = z.input<typeof GetTargetsInput>;

/** An amount per day, in the nutrient's unit (I1). */
export const Target = z.object({ code: TargetNutrient, kind: TargetKind, amount: z.number().positive() });
export type Target = z.infer<typeof Target>;

/** A limit or minimum per day, in the unit `LIMITS` gives it: the nutrient's, grams of a food group, or % of energy. */
export const Limit = z.object({ code: LimitCode, amount: z.number().positive() });
export type Limit = z.infer<typeof Limit>;

/** A person's targets on a day, and how close counts for them, which has no date. */
export const TargetsView = z.object({
  person_id: PersonId,
  on: LocalDate,
  targets: z.array(Target),
  limits: z.array(Limit),
  /** I2: what the built-in guideline fills in. */
  guideline: z.array(Limit),
  on_target_percent: z.int(),
  close_percent: z.int(),
  /** The version of the person's settings; null before they saved anything. */
  updated_at: Timestamp.nullable(),
});
export type TargetsView = z.infer<typeof TargetsView>;

/**
 * Your own targets and percentages, as a whole, from today on: a nutrient that is left out has no target. An amount is
 * above 0 with at most 3 decimals; a percentage is a whole number from 1 to 99, `close` above `on_target`.
 */
export const SetTargetsInput = z.object({
  targets: z
    .array(z.object({ code: TargetNutrient, amount: z.number().positive().max(1_000_000) }))
    .refine((targets) => new Set(targets.map((target) => target.code)).size === targets.length, "repeated_nutrient"),
  /** As a whole too: a limit that is left out is not checked. Without the field they stay as they are. */
  limits: z
    .array(
      z
        .object({ code: LimitCode, amount: z.number().positive().max(1_000_000) })
        .refine((limit) => LIMITS[limit.code].unit !== "percent_energy" || limit.amount <= 100, { error: "over_100_percent", path: ["amount"] }),
    )
    .refine((limits) => new Set(limits.map((limit) => limit.code)).size === limits.length, "repeated_limit")
    .optional(),
  on_target_percent: z.int().min(1).max(99),
  close_percent: z.int().min(1).max(99),
  expected_updated_at: Timestamp.nullable(),
}).refine((input) => input.close_percent > input.on_target_percent, { error: "not_above_on_target", path: ["close_percent"] });
export type SetTargetsInput = z.input<typeof SetTargetsInput>;

export const GetFoodValuesInput = z.object({ food_id: FoodId });
export type GetFoodValuesInput = z.input<typeof GetFoodValuesInput>;

/** Replaces the food's values as a whole. */
export const SetFoodValuesInput = z.object({
  food_id: FoodId,
  values: z
    .array(z.object({ code: NutrientCode, per_100: z.number(), per_measure: Measure.nullable().default(null), source: FoodValueSource }))
    .refine((values) => new Set(values.map((value) => value.code)).size === values.length, "repeated_nutrient"),
  /** Null when the food never had values. */
  expected_updated_at: Timestamp.nullable(),
});
export type SetFoodValuesInput = z.input<typeof SetFoodValuesInput>;

/** `per_measure` is what `per_100` is per 100 of, null for the food's own measure (B8a). */
export const FoodValue = z.object({ code: NutrientCode, per_100: Per100, per_measure: Measure.nullable(), source: FoodValueSource });
export type FoodValue = z.infer<typeof FoodValue>;

export const FoodValues = z.object({
  food_id: FoodId,
  values: z.array(FoodValue),
  /** Null when the food never had values. */
  updated_at: Timestamp.nullable(),
});
export type FoodValues = z.infer<typeof FoodValues>;

/**
 * B5b: which defaults a food gets, also before it is saved: its measure and the categories above it, each with how many
 * steps up it is (1 for one it is directly in). What is above those is looked up.
 */
export const GetFoodDefaultsInput = z.object({
  food_id: FoodId,
  measure: Measure,
  above: z.array(z.object({ category_id: FoodId, distance: z.int().positive() })).max(200),
});
export type GetFoodDefaultsInput = z.input<typeof GetFoodDefaultsInput>;

/** B5b: the values a food's categories give it, for the nutrients it has no value for. */
export const FoodDefaults = z.object({
  /** Empty while there is a conflict. `per_measure` is as in the food's own values. */
  values: z.array(FoodValue),
  /** The categories `values` come from. */
  from: z.array(FoodId),
  /** The nutrients on which the nearest categories disagree, and which those are. */
  conflicts: z.array(z.object({ code: NutrientCode, category_ids: z.array(FoodId).min(2) })),
  /** Categories above with values that aren't used, being measured the other way. */
  other_measure: z.array(FoodId),
});
export type FoodDefaults = z.infer<typeof FoodDefaults>;

export const GetFoodNutritionInput = z.object({ food_id: FoodId });
export type GetFoodNutritionInput = z.input<typeof GetFoodNutritionInput>;

/**
 * B5a: which products a nutrient's range covers. `default`: no product inside has the nutrient, and the category's own
 * default stands in (B5b). `none`: that has none either.
 */
export const RangeSource = z.enum(["in_stock", "all", "default", "none"]);
export type RangeSource = z.infer<typeof RangeSource>;

/** A product that a category's range leaves out, wholly or for some nutrients. */
export const LeftOut = z.object({ reason: z.literal("no_value"), food_id: FoodId, codes: z.array(NutrientCode).min(1) });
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
    /** The products in `used` whose values were converted with the default density, so with its margin (B8a). */
    assumed_density: z.array(FoodId),
    /** The products inside with no value of their own that use a category's defaults (B5b). */
    on_defaults: z.array(FoodId),
    /** Every product inside does, and has exactly the values this category gives. */
    all_on_its_defaults: z.boolean(),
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

export const GetRecipeNutritionInput = z.object({ recipe_id: RecipeId });
export type GetRecipeNutritionInput = z.input<typeof GetRecipeNutritionInput>;

/** E1a: a generic ingredient, and what it adds to the recipe's range. */
export const RangeShare = z.object({
  food_id: FoodId,
  /** The category's energy per 100 of this. */
  per: Measure,
  energy: NutrientValue,
  source: RangeSource,
  /** How many products are behind that energy. */
  products: z.int().nonnegative(),
  adds: Spread,
});
export type RangeShare = z.infer<typeof RangeShare>;

/** E6: why nothing at all can be calculated from a recipe. */
export const RecipeProblem = z.discriminatedUnion("code", [
  /** E5: `food_ids` are the ingredients the loop goes through. */
  z.object({ code: z.literal("loop"), food_ids: z.array(FoodId).min(1) }),
  z.object({ code: z.literal("no_ingredients") }),
  /** E9a: the pasted lines that still lack a food or an amount. */
  z.object({ code: z.literal("unconverted"), lines: z.array(z.object({ food_id: FoodId.nullable(), text: z.string().nullable() })) }),
]);
export type RecipeProblem = z.infer<typeof RecipeProblem>;

/** E6: a food without a value, and the most it could add, in the figures' own basis. */
export const MissingShare = z.object({ food_id: FoodId, could_add: Spread });
export type MissingShare = z.infer<typeof MissingShare>;

/** E4: per 100 g of finished dish. */
export const RecipeNutrition = z.object({
  recipe_id: RecipeId,
  values: NutrientValues,
  accuracy: Accuracy,
  problem: RecipeProblem.nullable(),
  /** The generic ingredients, at any depth, the widest in energy first. */
  ranges: z.array(RangeShare),
  /** The foods without a value, at any depth, the most energy first. */
  missing_values: z.array(MissingShare),
});
export type RecipeNutrition = z.infer<typeof RecipeNutrition>;

export const GetTemplateNutritionInput = z.object({
  template_id: RecipeTemplateId,
  /** How many times one person's bowl: above 0, with at most 3 decimals. */
  times: z.number().positive().default(1),
});
export type GetTemplateNutritionInput = z.input<typeof GetTemplateNutritionInput>;

/** E12: a part whose choice makes a range: its foods per 100, and what it adds to the bowl's range. */
export const PartShare = z.object({
  part_id: RecipeTemplatePartId,
  /** The part's own name, or null: then it is called what `food_id` is called. */
  name: z.string().nullable(),
  food_id: FoodId,
  /** `mixed`: some of its foods are in g and some in ml. */
  per: z.union([Measure, z.literal("mixed")]),
  energy: NutrientValue,
  /** How many products its range covers. */
  products: z.int().nonnegative(),
  /** Whether those are the ones in the house; false when it covers every food the part may use. */
  in_stock: z.boolean(),
  adds: Spread,
});
export type PartShare = z.infer<typeof PartShare>;

/** E12: one bowl, `times` times one person's. */
export const TemplateNutrition = z.object({
  template_id: RecipeTemplateId,
  times: z.number(),
  values: NutrientValues,
  accuracy: Accuracy,
  /** False without the stock module: then every food the parts may use counts. */
  stock_known: z.boolean(),
  /** The parts that add to a range, in the template's order. */
  ranges: z.array(PartShare),
  /** The foods the parts may take that have no value, each with what one of it in the bowl could add. */
  missing_values: z.array(MissingShare),
});
export type TemplateNutrition = z.infer<typeof TemplateNutrition>;

/** B11: a product with no value for some of the nutrients, in the order they are listed. */
export const Gap = z.object({ food_id: FoodId, missing: z.array(NutrientCode).min(1) });
export type Gap = z.infer<typeof Gap>;

export const Gaps = z.object({ gaps: z.array(Gap) });
export type Gaps = z.infer<typeof Gaps>;

/** Who in the household has nutrition on. */
export const Tracking = z.object({ person_ids: z.array(PersonId) });
export type Tracking = z.infer<typeof Tracking>;

/** What a meal serves. A cooked batch is valued as it was cooked (D12), and from its recipe where nothing was kept of it. */
export const Served = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("food"), food_id: FoodId }),
  z.object({ kind: z.literal("recipe"), recipe_id: RecipeId }),
  z.object({ kind: z.literal("cook"), cook_id: CookId, recipe_id: RecipeId }),
  /** A bowl being filled in, which is no recipe yet (F14): its lines, each in its food's measure, and what they make. */
  z.object({ kind: z.literal("lines"), lines: z.array(z.object({ food_id: FoodId, amount: z.number().positive() })).min(1), finished_g: z.number().positive() }),
]);
export type Served = z.infer<typeof Served>;

/**
 * E4, D12: what is kept of a cooked batch, per 100 g of finished dish: its recipe's figures at the start of the cook, and
 * what they rest on. `spreads` is how much each generic food adds to a range.
 */
export const CookNutrition = z.object({
  values: z.record(NutrientCode, KeptNutrientValue),
  weight_estimated: z.boolean(),
  generic: z.array(FoodId),
  spreads: z.array(z.object({ food_id: FoodId, adds: Spread })),
  assumed_density: z.array(FoodId),
  to_taste: z.array(FoodId),
  /** Grams of fruit and vegetables per 100 g; left out by cook runs saved before it was kept. */
  fruit_veg: KeptNutrientValue.optional(),
});
export type CookNutrition = z.infer<typeof CookNutrition>;

/**
 * `finished_weight_g` is the recipe's finished weight as the cook leaves it (E2); null while the cook doesn't set one.
 * `used` is what went into this batch and how much it made (F8), which its values then come from; null for a cook of
 * the recipe's own amounts.
 */
export const PrepareCookInput = z.object({
  recipe_id: RecipeId,
  finished_weight_g: z.number().positive().nullable().default(null),
  used: z.object({ lines: z.array(z.object({ food_id: FoodId, amount: z.number().positive() })).max(500), made_g: z.number().positive() }).nullable().default(null),
});
export type PrepareCookInput = z.input<typeof PrepareCookInput>;

export const SaveCookInput = z.object({ cook_id: CookId, nutrition: CookNutrition });
export type SaveCookInput = z.input<typeof SaveCookInput>;

export const RemoveCookInput = z.object({ cook_id: CookId });
export type RemoveCookInput = z.input<typeof RemoveCookInput>;

/** 0 to 1, where 1 is every meal of the day. */
const skippedShare = z.number().min(0).max(1).default(0);

/** F6: each person's meals on each day, with the grams (ml for a liquid food) they eat of each. */
export const TotalsInput = z.object({
  days: z.array(
    z.object({
      person_id: PersonId,
      date: LocalDate,
      meals: z.array(z.object({ entry_id: PlanEntryId, served: Served, grams: z.number().positive(), plate_weighed: z.boolean().default(false) })),
      /** F2a: how much of the day the person eats without logging it. It lowers every target by that much. */
      skipped_share: skippedShare,
      /** How many meals that is. */
      skipped_meals: z.int().nonnegative().default(0),
    }),
  ),
  /** F10: days gone by, answered from what was saved of them, for everyone with nutrition on. */
  past: z.array(LocalDate).default([]),
});
export type TotalsInput = z.input<typeof TotalsInput>;

/**
 * F3: the days to size portions for, each with every meal the person eats on it. `fixed`: its grams stay, and count
 * against the targets. `grams` are those saved, 0 for a meal that never had any. `share` is the part of the day the
 * person gives this meal (F3a), null when they have set no shares; a meal with share 0 keeps its grams.
 */
export const AutoPortionsInput = z.object({
  days: z.array(
    z.object({
      person_id: PersonId,
      date: LocalDate,
      meals: z.array(z.object({ entry_id: PlanEntryId, served: Served, grams: z.number().nonnegative(), fixed: z.boolean(), share: z.number().min(0).max(1).nullable().default(null) })),
      /** F2a: how much of the day the person eats without logging it. */
      skipped_share: skippedShare,
    }),
  ),
});
export type AutoPortionsInput = z.input<typeof AutoPortionsInput>;

/** A meal that could add too much for the day to be balanced (F3, E6): for which nutrients, and the foods that lack a value. */
export const LackingMeal = z.object({ entry_id: PlanEntryId, codes: z.array(TargetNutrient).min(1), missing: z.array(FoodId).min(1) });
export type LackingMeal = z.infer<typeof LackingMeal>;

/**
 * One person's day. `balanced`: the grams of the meals that were sized, in steps of 10; a meal left out keeps its own.
 * `no_energy_target` is also the answer for someone with nutrition off (A4).
 */
export const DayPortions = z.discriminatedUnion("status", [
  z.object({ status: z.literal("balanced"), person_id: PersonId, date: LocalDate, portions: z.array(z.object({ entry_id: PlanEntryId, grams: z.number().positive() })) }),
  z.object({ status: z.literal("no_energy_target"), person_id: PersonId, date: LocalDate }),
  z.object({ status: z.literal("unknown_value"), person_id: PersonId, date: LocalDate, lacking: z.array(LackingMeal).min(1) }),
]);
export type DayPortions = z.infer<typeof DayPortions>;

export const AutoPortions = z.object({ days: z.array(DayPortions) });
export type AutoPortions = z.infer<typeof AutoPortions>;

const marks = z.partialRecord(TargetNutrient, Mark);

/** A meal that makes a day's value a range, or leaves part of it unknown (F6a, E6). */
export const MealCause = z.object({ entry_id: PlanEntryId, ranged: z.array(NutrientCode), lacking: z.array(NutrientCode) });
export type MealCause = z.infer<typeof MealCause>;

/** One person's day: every nutrient's exact value, the marks of those they have a target for, and what it rests on. */
export const DayTotals = z.object({
  person_id: PersonId,
  date: LocalDate,
  values: NutrientValues,
  /** Grams of fruit and vegetables (I3). */
  fruit_veg: NutrientValue,
  marks,
  accuracy: Accuracy,
  causes: z.array(MealCause),
});
export type DayTotals = z.infer<typeof DayTotals>;

/** F6: one nutrient over the days of the week that have a meal. */
export const WeekNutrient = z.object({
  /** How many days count; those with a target, when any has one. */
  days: z.int().nonnegative(),
  total: ValueRange.nullable(),
  /** Those days' targets added up; null when none has one. */
  target: z.number().positive().nullable(),
  /** Per counted day. */
  average: ValueRange.nullable(),
  average_target: z.number().positive().nullable(),
  /** E6: the most that missing values could add to `total` and to `average`, and the foods without a value. */
  total_could_add: z.number().nonnegative(),
  average_could_add: z.number().nonnegative(),
  missing: z.array(FoodId),
  /** The counted days' total against their targets; null without a target. */
  mark: Mark.nullable(),
  /** F6a: the average per day, with what could be missing, is a range with the target in it. */
  could_be_over: z.boolean(),
});
export type WeekNutrient = z.infer<typeof WeekNutrient>;

export const FlagState = z.enum(["met", "not_met", "could_go_either_way", "not_checked"]);
export type FlagState = z.infer<typeof FlagState>;

/**
 * F7: a week against one limit or minimum, on the average per day. `limit`, `value` and `could_add` are in the unit
 * `LIMITS` gives the code. `value` is null when nothing can be said of it; `could_add` is the most the `missing` foods,
 * which lack a value, could add above its highest end (E6).
 */
export const Flag = z.object({
  code: LimitCode,
  limit: z.number().positive(),
  state: FlagState,
  value: ValueRange.nullable(),
  could_add: z.number().nonnegative(),
  missing: z.array(FoodId),
});
export type Flag = z.infer<typeof Flag>;

const shares = z.object({ protein: z.number(), carbohydrate: z.number(), fat: z.number() });

export const WeekTotals = z.object({
  person_id: PersonId,
  nutrients: z.record(TargetNutrient, WeekNutrient),
  /**
   * Per day over the days with a meal and none skipped (F7); null when there is no such day.
   */
  per_day: NutrientValues.nullable(),
  /** F7: the person's limits and minima, in the order they are listed. */
  flags: z.array(Flag),
  /** Days left out of `per_day` and the flags for a skipped meal. */
  skipped_days: z.int().nonnegative(),
  /** Each of protein, carbs and fat as a share of the grams of the three; null when it can't be told. */
  mix: z.object({ planned: shares.nullable(), target: shares.nullable() }),
  /** The generic foods that make the week a range, and how much each adds to it over the week. */
  ranged_by: z.array(z.object({ food_id: FoodId, adds: Spread })),
  accuracy: Accuracy,
  /** F11: the foods without a value among the week's meals, and the most they could add over the week. */
  missing_values: z.object({ food_ids: z.array(FoodId), could_add: Spread }),
  /** The dishes among the meals whose finished weight is estimated (F11). */
  estimated: z.array(FoodId),
  /** F11: how many of those meals were on a weighed plate. */
  plates_weighed: z.enum(["all", "some", "none"]),
  /** F2a: the meals of these days that weren't logged; the targets are lowered for them. */
  skipped_meals: z.int().nonnegative(),
});
export type WeekTotals = z.infer<typeof WeekTotals>;

export const Totals = z.object({
  /** How the person asking reads figures: their unit, and their own percentages for the marks' legend. */
  reader: z.object({ energy_unit: EnergyUnit, on_target_percent: z.int(), close_percent: z.int() }),
  days: z.array(DayTotals),
  weeks: z.array(WeekTotals),
  /** Of the days in `past`, those of which nothing was saved for a person. */
  not_saved: z.array(z.object({ person_id: PersonId, date: LocalDate })),
  /** What the foods of the saved days were called then. */
  names: z.array(z.object({ food_id: FoodId, name: z.string() })),
});
export type Totals = z.infer<typeof Totals>;

/** F10: the household's today, the day saving past days starts to count from. */
export const StartSavingInput = z.object({ today: LocalDate });
export type StartSavingInput = z.input<typeof StartSavingInput>;

/** `until` is the last day that has ended. */
export const DaysToSaveInput = z.object({ until: LocalDate });
export type DaysToSaveInput = z.input<typeof DaysToSaveInput>;

/** The days still to save, oldest first. */
export const DaysToSave = z.object({ dates: z.array(LocalDate) });
export type DaysToSave = z.infer<typeof DaysToSave>;

const portions = z.array(z.object({ person_id: PersonId, grams: z.number().positive(), plate_weighed: z.boolean().default(false) }));
const skips = z.array(z.object({ person_id: PersonId, skipped_share: skippedShare, skipped_meals: z.int().nonnegative().default(0) }));

/** F10: a day that has ended: every meal with who ate how many grams, and what each person skipped. */
export const SnapshotInput = z.object({
  date: LocalDate,
  entries: z.array(z.object({ entry_id: PlanEntryId, served: Served, portions })),
  skipped: skips,
});
export type SnapshotInput = z.input<typeof SnapshotInput>;

/**
 * F10, F10a: what changed on a saved day. `entries` are the meals added or changed, each with everyone who ate it now,
 * and `removed` those taken off the plan; a meal in neither is left as it is. `skipped` is as the plan has it now, and
 * `reskipped` the people whose skips of the day were changed.
 */
export const CorrectSnapshotInput = z.object({
  date: LocalDate,
  entries: z.array(z.object({ entry_id: PlanEntryId, served: Served, portions })),
  removed: z.array(PlanEntryId).default([]),
  skipped: skips,
  reskipped: z.array(PersonId).default([]),
});
export type CorrectSnapshotInput = z.input<typeof CorrectSnapshotInput>;

/** The cooked batches that have their values kept (D12). */
export const KeptCooks = z.object({ cook_ids: z.array(CookId) });
export type KeptCooks = z.infer<typeof KeptCooks>;
