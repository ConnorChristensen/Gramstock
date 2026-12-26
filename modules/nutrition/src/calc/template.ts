// A template's bowl (E12), before any food is picked: each part takes `pick_count` of the foods it could, so the lowest
// is its smallest contributions, the highest its largest and the average that many times their mean. A contribution is
// a food's value per 100 × its amount.
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient } from "./figures.ts";
import { scaledValue } from "./recipe.ts";
import type { FiguredLine } from "./recipe.ts";
import { sum } from "./sum.ts";

export interface BowlPart {
  readonly pick_count: number;
  readonly optional: boolean;
  /** The foods it could take, each with how much of it goes in one bowl. */
  readonly candidates: readonly FiguredLine[];
  /** Named as lacking values when a part that must be there has no food to take. */
  readonly stands_for: FoodId;
}

const total = (numbers: readonly number[]) => numbers.reduce((all, number) => all + number, 0);

export function partValue(part: BowlPart, code: NutrientCode): NutrientValue {
  if (part.candidates.length === 0) {
    return part.optional ? sum([]) : { status: "unknown", missing: [part.stands_for] };
  }
  const values = part.candidates.map((each) => scaledValue(each.figures.values[code], each.amount / 100));
  const known = values.flatMap((value) => (value.status === "unknown" ? [] : [value.range]));
  const missing = [...new Set(values.flatMap((value) => (value.status === "known" ? [] : value.missing)))];
  if (known.length === 0) {
    return { status: "unknown", missing };
  }
  const taken = Math.min(part.pick_count, values.length);
  const counted = Math.min(taken, known.length);
  // A food with no value might add nothing, so it can only lower the least the part gives.
  const lowest = [...known.map((range) => range.min), ...values.filter((value) => value.status === "unknown").map(() => 0)].sort((a, b) => a - b).slice(0, taken);
  const highest = known.map((range) => range.max).sort((a, b) => b - a).slice(0, counted);
  const max = total(highest);
  const min = total(lowest);
  // Kept inside the ends, which rounding in the division could step past.
  const avg = Math.min(max, Math.max(min, (counted * total(known.map((range) => range.avg))) / known.length));
  const range = { min, avg, max };
  return missing.length === 0 ? { status: "known", range } : { status: "at_least", range, missing };
}

export function bowlFigures(parts: readonly BowlPart[]): { values: NutrientValues; parts: NutrientValues[] } {
  const each = parts.map((part) => eachNutrient((code) => partValue(part, code)));
  return { values: eachNutrient((code) => sum(each.map((values) => values[code]))), parts: each };
}
