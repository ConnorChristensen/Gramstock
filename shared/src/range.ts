// `Range` is `{min, avg, max}` as a type, not three loose numbers (ERD section 11): it stops a range's
// ends being mixed up, and a range being treated as one exact value. The ends are always in order.
import { z } from "zod";
import { Grams } from "./amounts/gram.ts";
import { Millilitres } from "./amounts/millilitre.ts";

/** The code of the validation issue when the ends are out of order. */
export const RANGE_OUT_OF_ORDER = "range_out_of_order";

/** True if min ≤ avg ≤ max. Reuse it to build a range schema for another kind of value. */
export function isInOrder(range: { min: number; avg: number; max: number }): boolean {
  return range.min <= range.avg && range.avg <= range.max;
}

/** A range of amounts in grams. */
export const GramsRange = z
  .object({ min: Grams, avg: Grams, max: Grams })
  .refine(isInOrder, { error: RANGE_OUT_OF_ORDER });
export type GramsRange = z.infer<typeof GramsRange>;

/** A range of amounts in millilitres. */
export const MillilitresRange = z
  .object({ min: Millilitres, avg: Millilitres, max: Millilitres })
  .refine(isInOrder, { error: RANGE_OUT_OF_ORDER });
export type MillilitresRange = z.infer<typeof MillilitresRange>;

/** A range whose three ends are the same value: a measured quantity, not an estimate. */
export function exactRange<Value extends number>(value: Value): { min: Value; avg: Value; max: Value } {
  return { min: value, avg: value, max: value };
}

/** True if the range is a single value (no spread). */
export function isExact(range: { min: number; max: number }): boolean {
  return range.min === range.max;
}
