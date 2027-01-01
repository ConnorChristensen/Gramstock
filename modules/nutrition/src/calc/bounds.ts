// The most a food without a value could hold (E6), per 100 g or ml of it: nothing holds more of a nutrient than it
// weighs, and no food has more energy than pure fat. The food's known values narrow that.
import type { ValueRange } from "@gramstock/nutrition-contract/values";
import { mostPer100g } from "@gramstock/nutrition-contract/nutrients";
import { rateOf } from "@gramstock/shared/amounts/density";
import type { Density } from "@gramstock/shared/amounts/density";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient } from "./figures.ts";

/** What 100 ml weighs at most without a density: 1.5 g/ml, above syrup and honey. */
export const DENSEST_G_PER_ML = 1.5;

/** Grams per 100 g: how far the rounding of a label can put the known values below what they are. */
export const LABEL_MARGIN = 5;

/** The nutrients that are parts of a food's weight, none part of another. */
const PARTS: readonly NutrientCode[] = ["protein", "carbohydrate", "fat", "fibre", "salt"];

/** The grams 100 of a food weigh at most; `density` is the food's own or inherited one (B8), not the assumed one. */
export function weightPer100(measure: Measure, density?: Density): number {
  if (measure === "g") {
    return 100;
  }
  return 100 * (density === undefined ? DENSEST_G_PER_ML : rateOf("ml", "g", density));
}

/** `weight` is what 100 of the food weighs; `known` holds the values the food has, per 100. */
export function boundsOf(weight: number, known: Partial<Readonly<Record<NutrientCode, ValueRange>>> = {}): Record<NutrientCode, number> {
  const taken = PARTS.reduce((total, code) => total + (known[code]?.min ?? 0), 0);
  const part = Math.min(weight, Math.max(0, weight - taken + LABEL_MARGIN));
  const of = (code: NutrientCode) => known[code]?.max ?? part;
  return eachNutrient((code) => {
    if (code === "energy_kcal") {
      // Per 100 of the food's measure, ml too.
      return mostPer100g(code);
    }
    if (code === "sugars") {
      return of("carbohydrate");
    }
    return code === "saturated_fat" ? of("fat") : part;
  });
}
