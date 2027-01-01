// A recipe's figures per 100 g of finished dish (E4), each nutrient on its own (E6): the sum over its lines of each
// food's value per 100 × amount ÷ finished weight. A sub-recipe's dish is a line like any other, its figures worked
// out first. What a generic ingredient adds to the range is followed up through every level (E1a).
import type { Accuracy, NutrientValue, NutrientValues, Spread } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient } from "./figures.ts";
import { sum } from "./sum.ts";

/** A food's figures per 100 of its measure, and what they rest on. */
export interface Figures {
  readonly values: NutrientValues;
  readonly accuracy: Accuracy;
  /** For each generic food at any depth: how wide it makes each nutrient, per 100. */
  readonly spreads: ReadonlyMap<FoodId, Spread>;
  /** For each food at any depth that lacks a value: the most it could add, per 100. Not kept with saved figures. */
  readonly gaps: ReadonlyMap<FoodId, Spread>;
  /** Grams of fruit and vegetables per 100 (I3). */
  readonly group: NutrientValue;
}

export interface FiguredLine {
  /** In the food's measure. */
  readonly amount: number;
  readonly figures: Figures;
}

export const EXACT: Accuracy = { weight_estimated: false, generic: [], assumed_density: [], to_taste: [] };

export function scaledValue(value: NutrientValue, factor: number): NutrientValue {
  if (value.status === "unknown") {
    return value;
  }
  const { min, avg, max } = value.range;
  const range = { min: min * factor, avg: avg * factor, max: max * factor };
  return value.status === "known" ? { status: "known", range } : { ...value, range, could_add: value.could_add * factor };
}

/** The width of a range; what could be missing isn't part of it. */
export const widthOf = (value: NutrientValue): number => (value.status === "unknown" ? 0 : value.range.max - value.range.min);

export function spreadOf(values: NutrientValues): Spread {
  return eachNutrient((code) => widthOf(values[code]));
}

/** Each cause once, its amounts added up, scaled by what the line holding it is of the whole. */
export function addSpreads(into: Map<FoodId, Spread>, spreads: ReadonlyMap<FoodId, Spread>, factor: number): void {
  for (const [food, spread] of spreads) {
    const before = into.get(food);
    into.set(food, eachNutrient((code) => (before === undefined ? 0 : before[code]) + spread[code] * factor));
  }
}

export function mergeAccuracy(parts: readonly Accuracy[], weightEstimated = false): Accuracy {
  const all = (pick: (accuracy: Accuracy) => readonly FoodId[]) => [...new Set(parts.flatMap(pick))];
  return {
    weight_estimated: weightEstimated || parts.some((part) => part.weight_estimated),
    generic: all((accuracy) => accuracy.generic),
    assumed_density: all((accuracy) => accuracy.assumed_density),
    to_taste: all((accuracy) => accuracy.to_taste),
  };
}

/** The figures of something that can't be calculated at all (E6). */
export function unknownValues(food: FoodId): NutrientValues {
  return eachNutrient(() => ({ status: "unknown", missing: [food] }));
}

/** The part of a value nothing is known of, that a food could add up to `most` of. */
export function noValue(food: FoodId, most: number): NutrientValue {
  return { status: "at_least", range: { min: 0, avg: 0, max: 0 }, could_add: most, missing: [food] };
}

/** A food with no values at all: `bounds` is the most it could hold per 100, and `weight` what 100 of it weighs (E6). */
export function noValues(food: FoodId, bounds: Record<NutrientCode, number>, weight: number): Figures {
  return { values: eachNutrient((code) => noValue(food, bounds[code])), accuracy: EXACT, spreads: new Map(), gaps: new Map([[food, bounds]]), group: noValue(food, weight) };
}

/** `lines` is not empty, and `finished_g` is above 0. */
export function recipeFigures(lines: readonly FiguredLine[], finished_g: number, estimated: boolean): Figures {
  const spreads = new Map<FoodId, Spread>();
  const gaps = new Map<FoodId, Spread>();
  for (const line of lines) {
    addSpreads(spreads, line.figures.spreads, line.amount / finished_g);
    addSpreads(gaps, line.figures.gaps, line.amount / finished_g);
  }
  return {
    values: eachNutrient((code) => sum(lines.map((line) => scaledValue(line.figures.values[code], line.amount / finished_g)))),
    accuracy: mergeAccuracy(lines.map((line) => line.figures.accuracy), estimated),
    spreads,
    gaps,
    group: sum(lines.map((line) => scaledValue(line.figures.group, line.amount / finished_g))),
  };
}

/** The foods that could add the most first: by energy, then by all the grams. */
export function missingShares(gaps: ReadonlyMap<FoodId, Spread>): { food_id: FoodId; could_add: Spread }[] {
  const grams = (spread: Spread) => NutrientCode.options.reduce((total, code) => total + (code === "energy_kcal" ? 0 : spread[code]), 0);
  return [...gaps]
    .map(([food_id, could_add]) => ({ food_id, could_add }))
    .sort((a, b) => b.could_add.energy_kcal - a.could_add.energy_kcal || grams(b.could_add) - grams(a.could_add) || (a.food_id < b.food_id ? -1 : 1));
}
