// What the operations take and answer. A value here is a plain number per 100 g or ml in the nutrient's unit, with at most
// three decimals; a nutrient that is left out is unknown (E6).
import { z } from "zod";
import { Measure } from "@gramstock/shared/amounts/shared";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId, RecipeId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Per100, TargetNutrient } from "./nutrients.ts";
import { EnergyUnit, FoodValueSource, TargetKind } from "./records.ts";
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

/** `on` is the day the targets are asked for; null for the household's today. */
export const GetTargetsInput = z.object({ person_id: PersonId, on: LocalDate.nullable().default(null) });
export type GetTargetsInput = z.input<typeof GetTargetsInput>;

/** An amount per day, in the nutrient's unit (I1). */
export const Target = z.object({ code: TargetNutrient, kind: TargetKind, amount: z.number().positive() });
export type Target = z.infer<typeof Target>;

/** A person's targets on a day, and how close counts for them, which has no date. */
export const TargetsView = z.object({
  person_id: PersonId,
  on: LocalDate,
  targets: z.array(Target),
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

export const GetRecipeNutritionInput = z.object({ recipe_id: RecipeId });
export type GetRecipeNutritionInput = z.input<typeof GetRecipeNutritionInput>;

/** How wide a range each nutrient gets from one cause, in the figures' own basis. A nutrient that isn't known adds nothing. */
export const Spread = z.record(NutrientCode, z.number().nonnegative());
export type Spread = z.infer<typeof Spread>;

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

/** E4: per 100 g of finished dish. */
export const RecipeNutrition = z.object({
  recipe_id: RecipeId,
  values: NutrientValues,
  accuracy: Accuracy,
  problem: RecipeProblem.nullable(),
  /** The generic ingredients, at any depth, the widest in energy first. */
  ranges: z.array(RangeShare),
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
