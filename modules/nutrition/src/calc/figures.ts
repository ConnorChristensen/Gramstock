// The shapes an answer's figures take: a food's own values as figures, and the rounding of an answer.
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";

/** One value for every nutrient, each worked out on its own. */
export function eachNutrient<Result>(value: (code: NutrientCode) => Result): Record<NutrientCode, Result> {
  return {
    energy_kcal: value("energy_kcal"),
    protein: value("protein"),
    carbohydrate: value("carbohydrate"),
    fat: value("fat"),
    fibre: value("fibre"),
    sugars: value("sugars"),
    saturated_fat: value("saturated_fat"),
    salt: value("salt"),
  };
}

/** Figures are calculated unrounded, and answered to 0.001. */
export const roundedNumber = (number: number): number => Math.round(number * 1000) / 1000;

export function rounded(value: NutrientValue): NutrientValue {
  if (value.status === "unknown") {
    return value;
  }
  const { min, avg, max } = value.range;
  const range = { min: roundedNumber(min), avg: roundedNumber(avg), max: roundedNumber(max) };
  return value.status === "known" ? { status: "known", range } : { ...value, range, could_add: roundedNumber(value.could_add) };
}

/** The most that could be missing from a value; 0 for one that is known. */
export const couldAdd = (value: NutrientValue): number => (value.status === "at_least" ? value.could_add : 0);

export const missingOf = (value: NutrientValue): readonly FoodId[] => (value.status === "known" ? [] : value.missing);

export const roundedAll = (values: NutrientValues): NutrientValues => eachNutrient((code) => rounded(values[code]));
