// A week against its targets (F6, F6a): for each nutrient, the days that have a meal and a complete value, against the
// targets of those same days. A day whose value is incomplete is left out and named.
import type { WeekNutrient } from "@gramstock/nutrition-contract/inputs";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { LocalDate } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { judge } from "./judge.ts";
import type { Percents } from "./judge.ts";
import { scaledValue } from "./recipe.ts";
import { sum } from "./sum.ts";

/** A day with at least one meal for the person. */
export interface WeekDayValues {
  readonly date: LocalDate;
  readonly values: NutrientValues;
  readonly targets: Partial<Readonly<Record<TargetNutrient, number>>>;
}

export function weekNutrient(code: TargetNutrient, days: readonly WeekDayValues[], percents: Percents): WeekNutrient {
  const complete = days.filter((day) => day.values[code].status === "known");
  const aimed = complete.filter((day) => day.targets[code] !== undefined);
  const counted = aimed.length === 0 ? complete : aimed;
  const left_out = days.filter((day) => day.values[code].status !== "known").map((day) => day.date);
  if (counted.length === 0) {
    const missing = [...new Set<FoodId>(days.flatMap((day) => missingOf(day.values[code])))];
    const wanted = days.some((day) => day.targets[code] !== undefined);
    return { days: 0, total: null, target: null, average: null, average_target: null, left_out, mark: wanted && missing.length > 0 ? { status: "data_missing", missing } : null, could_be_over: false };
  }
  const total = sum(counted.map((day) => day.values[code]));
  const range = total.status === "unknown" ? { min: 0, avg: 0, max: 0 } : total.range;
  const average = { min: range.min / counted.length, avg: range.avg / counted.length, max: range.max / counted.length };
  const target = aimed.length === 0 ? null : aimed.reduce((all, day) => all + (day.targets[code] ?? 0), 0);
  const average_target = target === null ? null : target / counted.length;
  return {
    days: counted.length,
    total: range,
    target,
    average,
    average_target,
    left_out,
    mark: target === null ? null : judge(total, target, "target", percents),
    could_be_over: average_target !== null && average.min <= average_target && average_target < average.max,
  };
}

function missingOf(value: NutrientValue): readonly FoodId[] {
  return value.status === "known" ? [] : value.missing;
}

/** Each of the three as a share of their grams; null when one isn't there or all are 0. */
export function mixOf(protein: number | null, carbohydrate: number | null, fat: number | null) {
  if (protein === null || carbohydrate === null || fat === null || protein + carbohydrate + fat === 0) {
    return null;
  }
  const all = protein + carbohydrate + fat;
  return { protein: protein / all, carbohydrate: carbohydrate / all, fat: fat / all };
}

/** The average per day over every day with a meal, incomplete ones included with their known part (F7). */
export function perDay(days: readonly NutrientValues[], code: keyof NutrientValues): NutrientValue {
  return scaledValue(sum(days.map((values) => values[code])), days.length === 0 ? 0 : 1 / days.length);
}
