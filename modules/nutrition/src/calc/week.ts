// A week against its targets (F6, F6a): for each nutrient, the days that have a meal, against the targets of those same
// days. Missing values widen the range and never leave a day out (E6).
import type { WeekNutrient } from "@gramstock/nutrition-contract/inputs";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { LocalDate } from "@gramstock/shared/dates";
import { couldAdd, missingOf } from "./figures.ts";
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
  const aimed = days.filter((day) => day.targets[code] !== undefined);
  const counted = aimed.length === 0 ? days : aimed;
  const total = sum(counted.map((day) => day.values[code]));
  const target = aimed.length === 0 ? null : aimed.reduce((all, day) => all + (day.targets[code] ?? 0), 0);
  const average_target = target === null ? null : target / counted.length;
  const missing = [...missingOf(total)];
  // No day, or a meal that can't be calculated: nothing to add up.
  if (counted.length === 0 || total.status === "unknown") {
    const mark = target === null || missing.length === 0 ? null : { status: "data_missing" as const, missing };
    return { days: counted.length, total: null, target, average: null, average_target, total_could_add: 0, average_could_add: 0, missing, mark, could_be_over: false };
  }
  const { range } = total;
  const average = { min: range.min / counted.length, avg: range.avg / counted.length, max: range.max / counted.length };
  const total_could_add = couldAdd(total);
  const average_could_add = counted.length === 0 ? 0 : total_could_add / counted.length;
  return {
    days: counted.length,
    total: range,
    target,
    average,
    average_target,
    total_could_add,
    average_could_add,
    missing,
    mark: target === null ? null : judge(total, target, "target", percents),
    could_be_over: average_target !== null && average.min <= average_target && average_target < average.max + average_could_add,
  };
}

/** Each of the three as a share of their grams; null when one isn't there or all are 0. */
export function mixOf(protein: number | null, carbohydrate: number | null, fat: number | null) {
  if (protein === null || carbohydrate === null || fat === null || protein + carbohydrate + fat === 0) {
    return null;
  }
  const all = protein + carbohydrate + fat;
  return { protein: protein / all, carbohydrate: carbohydrate / all, fat: fat / all };
}

/** The average per day over the days given (F7). At least one day. */
export function perDay(days: readonly NutrientValues[], code: keyof NutrientValues): NutrientValue {
  return scaledValue(sum(days.map((values) => values[code])), 1 / days.length);
}
