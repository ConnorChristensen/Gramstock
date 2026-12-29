// A recipe's figures per 100 g of finished dish (E4), each nutrient on its own (E6): the sum over its lines of each
// food's value per 100 × amount ÷ finished weight. A sub-recipe's dish is a line like any other, its figures worked
// out first. What a generic ingredient adds to the range is followed up through every level (E1a).
import type { Accuracy, NutrientValue, NutrientValues, Spread } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import { eachNutrient } from "./figures.ts";
import { sum } from "./sum.ts";

/** A food's figures per 100 of its measure, and what they rest on. */
export interface Figures {
  readonly values: NutrientValues;
  readonly accuracy: Accuracy;
  /** For each generic food at any depth: how wide it makes each nutrient, per 100. */
  readonly spreads: ReadonlyMap<FoodId, Spread>;
  /** Grams of fruit and vegetables per 100 (I3). */
  readonly group: NutrientValue;
  /** The foods counted in them on an unconfirmed guess. */
  readonly guessed: readonly FoodId[];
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
  return { ...value, range: { min: min * factor, avg: avg * factor, max: max * factor } };
}

export const widthOf = (value: NutrientValue): number => (value.status === "unknown" ? 0 : value.range.max - value.range.min);

export function spreadOf(values: NutrientValues): Spread {
  return eachNutrient((code) => widthOf(values[code]));
}

/** Each cause once, its widths added up, scaled by what the line holding it is of the whole. */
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

/** Figures of which nothing is known, naming the food that lacks them. */
export function nothingKnown(food: FoodId): Figures {
  const unknown: NutrientValue = { status: "unknown", missing: [food] };
  return { values: eachNutrient(() => unknown), accuracy: EXACT, spreads: new Map(), group: unknown, guessed: [] };
}

/** `lines` is not empty, and `finished_g` is above 0. */
export function recipeFigures(lines: readonly FiguredLine[], finished_g: number, estimated: boolean): Figures {
  const spreads = new Map<FoodId, Spread>();
  for (const line of lines) {
    addSpreads(spreads, line.figures.spreads, line.amount / finished_g);
  }
  return {
    values: eachNutrient((code) => sum(lines.map((line) => scaledValue(line.figures.values[code], line.amount / finished_g)))),
    accuracy: mergeAccuracy(lines.map((line) => line.figures.accuracy), estimated),
    spreads,
    group: sum(lines.map((line) => scaledValue(line.figures.group, line.amount / finished_g))),
    guessed: [...new Set(lines.flatMap((line) => line.figures.guessed))],
  };
}
