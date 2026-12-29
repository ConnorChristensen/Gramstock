// A week against a person's limits and minima (F7), on the average per day. No percentages: a limit is met or it isn't,
// and a range that crosses it could go either way. Unknown is not low (E6).
import type { Flag, FlagState } from "@gramstock/nutrition-contract/inputs";
import { LimitCode, LIMITS } from "@gramstock/nutrition-contract/limits";
import type { LimitKind } from "@gramstock/nutrition-contract/limits";
import type { NutrientValue, NutrientValues, ValueRange } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { scaledValue } from "./recipe.ts";
import { sum } from "./sum.ts";

/** Floating-point noise must not push a value over a boundary it is on. */
const NOISE = 1e-6;

const KCAL_PER_GRAM_OF_FAT = 9;

/** A day with at least one meal for the person. */
export interface FlagDay {
  readonly values: NutrientValues;
  readonly group: NutrientValue;
  readonly guessed: readonly FoodId[];
  /** That day's limits and minima. */
  readonly limits: Partial<Readonly<Record<LimitCode, number>>>;
  /** A meal of it was skipped, so what was eaten is unknown. */
  readonly skipped: boolean;
}

function stateOf(value: NutrientValue, limit: number, kind: LimitKind): FlagState {
  if (value.status === "unknown") {
    return "not_checked";
  }
  const { min, max } = value.range;
  const reaches = (number: number) => number >= limit - NOISE;
  const passes = (number: number) => number > limit + NOISE;
  if (value.status === "at_least") {
    if (kind === "min") {
      return reaches(min) ? "met" : "not_checked";
    }
    return passes(min) ? "not_met" : "not_checked";
  }
  if (kind === "min") {
    return reaches(min) ? "met" : reaches(max) ? "could_go_either_way" : "not_met";
  }
  return !passes(max) ? "met" : passes(min) ? "not_met" : "could_go_either_way";
}

const missingOf = (value: NutrientValue): readonly FoodId[] => (value.status === "known" ? [] : value.missing);

/** Grams of fat as a share of the energy, in %. Both are sums over the same days. */
function shareOfEnergy(grams: NutrientValue, energy: NutrientValue, limit: number): { state: FlagState; value: ValueRange | null; partial: boolean; missing: FoodId[] } {
  const missing = [...new Set([...missingOf(energy), ...missingOf(grams)])];
  if (energy.status !== "known" || grams.status === "unknown" || energy.range.min <= 0) {
    return { state: "not_checked", value: null, partial: false, missing };
  }
  const share = (fat: number, kcal: number) => (fat * KCAL_PER_GRAM_OF_FAT * 100) / kcal;
  const min = share(grams.range.min, energy.range.max);
  if (grams.status === "at_least") {
    return { state: min > limit + NOISE ? "not_met" : "not_checked", value: { min, avg: min, max: min }, partial: true, missing };
  }
  const max = share(grams.range.max, energy.range.min);
  const value = { min, avg: Math.min(max, Math.max(min, share(grams.range.avg, energy.range.avg))), max };
  return { state: stateOf({ status: "known", range: value }, limit, "max"), value, partial: false, missing: [] };
}

export function flagsOf(days: readonly FlagDay[]): Flag[] {
  return LimitCode.options.flatMap((code): Flag[] => {
    const { subject, kind, unit } = LIMITS[code];
    const set = days.filter((day) => day.limits[code] !== undefined);
    if (set.length === 0) {
      return [];
    }
    const counted = set.filter((day) => !day.skipped);
    const over = counted.length === 0 ? set : counted;
    const limit = over.reduce((total, day) => total + (day.limits[code] ?? 0), 0) / over.length;
    const guessed = "food_group" in subject ? [...new Set(counted.flatMap((day) => day.guessed))] : [];
    if (counted.length === 0) {
      return [{ code, limit, state: "not_checked", value: null, partial: false, missing: [], guessed }];
    }
    const total = sum(counted.map((day) => ("nutrient" in subject ? day.values[subject.nutrient] : day.group)));
    if (unit === "percent_energy") {
      return [{ code, limit, ...shareOfEnergy(total, sum(counted.map((day) => day.values.energy_kcal)), limit), guessed }];
    }
    const average = scaledValue(total, 1 / counted.length);
    return [
      {
        code,
        limit,
        state: stateOf(average, limit, kind),
        value: average.status === "unknown" ? null : average.range,
        partial: average.status === "at_least",
        missing: [...missingOf(average)],
        guessed,
      },
    ];
  });
}
