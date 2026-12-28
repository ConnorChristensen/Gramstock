// The value every calculation and answer uses: per nutrient a range that is known, known in part, or unknown, never 0 (E6).
// Numbers here are plain, in the nutrient's unit.
import { z } from "zod";
import { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { isInOrder, RANGE_OUT_OF_ORDER } from "@gramstock/shared/range";

export const ValueRange = z
  .object({ min: z.number().nonnegative(), avg: z.number().nonnegative(), max: z.number().nonnegative() })
  .refine(isInOrder, { error: RANGE_OUT_OF_ORDER });
export type ValueRange = z.infer<typeof ValueRange>;

export const NutrientValue = z.discriminatedUnion("status", [
  z.object({ status: z.literal("known"), range: ValueRange }),
  /** The known part only; `missing` are the foods that lack a value (E6). */
  z.object({ status: z.literal("at_least"), range: ValueRange, missing: z.array(FoodId).min(1) }),
  z.object({ status: z.literal("unknown"), missing: z.array(FoodId).min(1) }),
]);
export type NutrientValue = z.infer<typeof NutrientValue>;

/** One value for every nutrient. */
export const NutrientValues = z.record(NutrientCode, NutrientValue);
export type NutrientValues = z.infer<typeof NutrientValues>;

/** How wide a range each nutrient gets from one cause, in the figures' own basis. A nutrient that isn't known adds nothing. */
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
