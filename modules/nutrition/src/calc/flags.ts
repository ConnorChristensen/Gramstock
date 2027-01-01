// A week against a person's limits and minima (F7), on the average per day. No percentages: a limit is met or it isn't,
// and a range that crosses it could go either way. With values missing, that answer stands only if the most they could
// add wouldn't change it (E6).
import type { Flag, FlagState } from "@gramstock/nutrition-contract/inputs";
import { LimitCode, LIMITS } from "@gramstock/nutrition-contract/limits";
import type { LimitKind } from "@gramstock/nutrition-contract/limits";
import type { NutrientValue, NutrientValues, ValueRange } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { couldAdd, missingOf } from "./figures.ts";
import { scaledValue } from "./recipe.ts";
import { sum } from "./sum.ts";

/** Floating-point noise must not push a value over a boundary it is on. */
const NOISE = 1e-6;

const KCAL_PER_GRAM_OF_FAT = 9;

/** A day with at least one meal for the person. */
export interface FlagDay {
  readonly values: NutrientValues;
  readonly group: NutrientValue;
  /** That day's limits and minima. */
  readonly limits: Partial<Readonly<Record<LimitCode, number>>>;
  /** A meal of it was skipped, so what was eaten is unknown. */
  readonly skipped: boolean;
}

function stateOf({ min, max }: Pick<ValueRange, "min" | "max">, limit: number, kind: LimitKind): FlagState {
  const reaches = (number: number) => number >= limit - NOISE;
  const passes = (number: number) => number > limit + NOISE;
  if (kind === "min") {
    return reaches(min) ? "met" : reaches(max) ? "could_go_either_way" : "not_met";
  }
  return !passes(max) ? "met" : passes(min) ? "not_met" : "could_go_either_way";
}

type Checked = Pick<Flag, "state" | "value" | "could_add" | "missing">;

const NOT_CHECKED = { state: "not_checked", value: null, could_add: 0 } as const;

/** `known` is how the known part is judged, and `certain` where the true value is sure to be. */
function checked(known: FlagState, certain: Pick<ValueRange, "min" | "max">, limit: number, kind: LimitKind, missing: readonly FoodId[]): FlagState {
  return missing.length === 0 || stateOf(certain, limit, kind) === known ? known : "not_checked";
}

function ofAmount(value: NutrientValue, limit: number, kind: LimitKind): Checked {
  const missing = [...missingOf(value)];
  if (value.status === "unknown") {
    return { ...NOT_CHECKED, missing };
  }
  const could_add = couldAdd(value);
  const { min, max } = value.range;
  return { state: checked(stateOf(value.range, limit, kind), { min, max: max + could_add }, limit, kind, missing), value: value.range, could_add, missing };
}

/** Grams of fat as a share of the energy, in %. Both are sums over the same days. */
function shareOfEnergy(grams: NutrientValue, energy: NutrientValue, limit: number): Checked {
  const missing = [...new Set([...missingOf(energy), ...missingOf(grams)])];
  if (energy.status === "unknown" || grams.status === "unknown") {
    return { ...NOT_CHECKED, missing };
  }
  const mostEnergy = energy.range.max + couldAdd(energy);
  // With no values missing, energy that could be 0 has no share.
  if (mostEnergy <= 0 || (missing.length === 0 && energy.range.min <= 0)) {
    return { ...NOT_CHECKED, missing };
  }
  const share = (fat: number, kcal: number) => (kcal <= 0 ? 0 : (fat * KCAL_PER_GRAM_OF_FAT * 100) / kcal);
  const divisible = energy.range.min > 0;
  const max = divisible ? share(grams.range.max, energy.range.min) : 0;
  const min = share(grams.range.min, mostEnergy);
  // Fat can't give more than all the energy, whatever is missing.
  const most = missing.length === 0 ? max : Math.max(max, divisible ? Math.min(100, share(grams.range.max + couldAdd(grams), energy.range.min)) : 100);
  const value = { min: Math.min(min, max), avg: Math.min(max, Math.max(Math.min(min, max), share(grams.range.avg, energy.range.avg))), max };
  const known: FlagState = divisible ? stateOf({ min: share(grams.range.min, energy.range.max), max }, limit, "max") : "not_checked";
  return { state: checked(known, { min, max: most }, limit, "max", missing), value, could_add: most - max, missing };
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
    if (counted.length === 0) {
      return [{ code, limit, ...NOT_CHECKED, missing: [] }];
    }
    const total = sum(counted.map((day) => ("nutrient" in subject ? day.values[subject.nutrient] : day.group)));
    if (unit === "percent_energy") {
      return [{ code, limit, ...shareOfEnergy(total, sum(counted.map((day) => day.values.energy_kcal)), limit) }];
    }
    return [{ code, limit, ...ofAmount(scaledValue(total, 1 / counted.length), limit, kind) }];
  });
}
