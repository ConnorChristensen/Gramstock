// Adding up figures (E6): ranges add end by end, and so does what could be missing, kept apart from them. The sum is
// known when every part is, else at least the known pieces, naming every food that lacks a value once. Only a part that
// can't be calculated at all makes it unknown.
import type { NutrientValue, ValueRange } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { couldAdd, missingOf } from "./figures.ts";

const NOTHING: ValueRange = { min: 0, avg: 0, max: 0 };

/** The sum of no parts is a known 0: nothing was eaten, and nothing is missing. */
export function sum(parts: readonly NutrientValue[]): NutrientValue {
  const missing = [...new Set<FoodId>(parts.flatMap(missingOf))];
  if (parts.some((part) => part.status === "unknown")) {
    return { status: "unknown", missing };
  }
  const range = parts.reduce((total, part) => (part.status === "unknown" ? total : { min: total.min + part.range.min, avg: total.avg + part.range.avg, max: total.max + part.range.max }), NOTHING);
  return missing.length === 0 ? { status: "known", range } : { status: "at_least", range, could_add: parts.reduce((total, part) => total + couldAdd(part), 0), missing };
}
