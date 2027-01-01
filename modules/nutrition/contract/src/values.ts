// The value every calculation and answer uses (E6): per nutrient a range that is known, or known in part with the most
// that is missing, or unknown, never 0.
// Numbers here are plain, in the nutrient's unit.
import { z } from "zod";
import { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { isInOrder, RANGE_OUT_OF_ORDER } from "@gramstock/shared/range";

export const ValueRange = z
  .object({ min: z.number().nonnegative(), avg: z.number().nonnegative(), max: z.number().nonnegative() })
  .refine(isInOrder, { error: RANGE_OUT_OF_ORDER });
export type ValueRange = z.infer<typeof ValueRange>;

const known = z.object({ status: z.literal("known"), range: ValueRange });
/**
 * `range` is the known part only, 0 when nothing is known; `missing` are the foods that lack a value, and `could_add` is
 * the most they could add. The true value is between `range.min` and `range.max + could_add` (E6).
 */
const atLeast = z.object({ status: z.literal("at_least"), range: ValueRange, could_add: z.number().nonnegative(), missing: z.array(FoodId).min(1) });
/** Only of something that can't be calculated at all (E6). */
const unknown = z.object({ status: z.literal("unknown"), missing: z.array(FoodId).min(1) });

export const NutrientValue = z.discriminatedUnion("status", [known, atLeast, unknown]);
export type NutrientValue = z.infer<typeof NutrientValue>;

/** Where a value is sure to be: its range, with what could be missing above it (E6). */
export function certainRange(range: ValueRange, could_add: number): { min: number; max: number } {
  return { min: range.min, max: range.max + could_add };
}

/** As a cook run keeps it between its steps: one started before `could_add` was kept has none. */
export const KeptNutrientValue = z.discriminatedUnion("status", [known, atLeast.partial({ could_add: true }), unknown]);
export type KeptNutrientValue = z.infer<typeof KeptNutrientValue>;

/** One value for every nutrient. */
export const NutrientValues = z.record(NutrientCode, NutrientValue);
export type NutrientValues = z.infer<typeof NutrientValues>;

/** An amount of each nutrient from one cause, in the figures' own basis: how wide it makes a range, or the most it could add. */
export const Spread = z.record(NutrientCode, z.number().nonnegative());
export type Spread = z.infer<typeof Spread>;

/** What makes a figure less than exact (F11): the foods behind each cause. */
export const Accuracy = z.object({
  weight_estimated: z.boolean(),
  /** Categories: their values are a range over the products inside (B5). */
  generic: z.array(FoodId),
  assumed_density: z.array(FoodId),
  to_taste: z.array(FoodId),
});
export type Accuracy = z.infer<typeof Accuracy>;

/**
 * F6: how a day's or a week's value compares with a target. `side` is null when on target. `could_be`: the two ends of
 * a range would be marked differently, so this is the mark of the average. `data_missing`: an unknown part leaves it
 * open (E6); `missing` are the foods that lack the value.
 */
export const Mark = z.discriminatedUnion("status", [
  z.object({ status: z.enum(["on", "close", "off"]), side: z.enum(["over", "under"]).nullable(), could_be: z.boolean() }),
  z.object({ status: z.literal("data_missing"), missing: z.array(FoodId).min(1) }),
]);
export type Mark = z.infer<typeof Mark>;
