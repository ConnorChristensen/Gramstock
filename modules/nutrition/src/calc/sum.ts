// Adding up figures (E6): ranges add end by end. The sum is known when every part is, unknown when no part has a known
// piece, and else at least the known pieces, naming every food that lacks a value once.
import type { NutrientValue, ValueRange } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";

const NOTHING: ValueRange = { min: 0, avg: 0, max: 0 };

/** The sum of no parts is a known 0: nothing was eaten, and nothing is missing. */
export function sum(parts: readonly NutrientValue[]): NutrientValue {
  const ranges = parts.flatMap((part) => (part.status === "unknown" ? [] : [part.range]));
  const missing = [...new Set<FoodId>(parts.flatMap((part) => (part.status === "known" ? [] : part.missing)))];
  const range = ranges.reduce((total, each) => ({ min: total.min + each.min, avg: total.avg + each.avg, max: total.max + each.max }), NOTHING);
  if (missing.length === 0) {
    return { status: "known", range };
  }
  return ranges.length === 0 ? { status: "unknown", missing } : { status: "at_least", range, missing };
}
