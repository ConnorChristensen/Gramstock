// A template's bowl (E12), before any food is picked. A part takes up to its maximum of the foods in the house; short of
// its minimum there, the rest can be any other food it allows. Of n foods taken from several, the lowest is the n smallest
// contributions, the highest the n largest and the average n times their mean. A contribution is a food's value per 100 × its amount.
import type { NutrientValue, NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { couldAdd, eachNutrient, missingOf } from "./figures.ts";
import { scaledValue } from "./recipe.ts";
import type { FiguredLine } from "./recipe.ts";
import { sum } from "./sum.ts";

export interface BowlPart {
  readonly min_count: number;
  readonly max_count: number | null;
  /** The foods to take first, each with how much of it goes in one bowl: those in the house, or all it allows without stock. */
  readonly stocked: readonly FiguredLine[];
  /** The other foods it allows, which fill what is short of the minimum. */
  readonly others: readonly FiguredLine[];
  /** Named when a part that must be there has no food to take, so that the bowl can't be calculated. */
  readonly stands_for: FoodId;
}

const total = (numbers: readonly number[]) => numbers.reduce((all, number) => all + number, 0);

/**
 * What `taken` of these foods give, 1 or more and no more than there are. A food with no value adds nothing to the
 * lowest, doesn't count in the range or its average, and may add up to its bound above it (E6).
 */
function poolValue(foods: readonly FiguredLine[], taken: number, code: NutrientCode): NutrientValue {
  const values = foods.map((each) => scaledValue(each.figures.values[code], each.amount / 100));
  const missing = [...new Set(values.flatMap(missingOf))];
  const found = values.flatMap((value) => (value.status === "unknown" ? [] : [{ range: value.range, most: value.range.max + couldAdd(value), valued: value.status === "known" || value.range.max > 0 }]));
  if (found.length < values.length) {
    return { status: "unknown", missing };
  }
  const known = found.flatMap((each) => (each.valued ? [each.range] : []));
  const counted = Math.min(taken, known.length);
  const largest = (numbers: number[], count: number) => total(numbers.sort((a, b) => b - a).slice(0, count));
  const min = total(found.map(({ range }) => range.min).sort((a, b) => a - b).slice(0, taken));
  const max = largest(known.map((range) => range.max), counted);
  // Kept inside the ends, which rounding in the division could step past.
  const avg = known.length === 0 ? 0 : Math.min(max, Math.max(min, (counted * total(known.map((range) => range.avg))) / known.length));
  const range = { min, avg, max: Math.max(min, max) };
  const could_add = Math.max(0, largest(found.map((each) => each.most), taken) - range.max);
  return missing.length === 0 ? { status: "known", range } : { status: "at_least", range, could_add, missing };
}

/** The foods a part's bowl is worked out over, and how many of each lot it takes. */
export function poolsOf(part: BowlPart): { foods: readonly FiguredLine[]; taken: number }[] {
  const first = Math.min(part.max_count ?? part.stocked.length, part.stocked.length);
  const short = Math.min(Math.max(0, part.min_count - first), part.others.length);
  return [{ foods: part.stocked, taken: first }, { foods: part.others, taken: short }].filter((pool) => pool.taken > 0);
}

export function partValue(part: BowlPart, code: NutrientCode): NutrientValue {
  const pools = poolsOf(part);
  if (pools.length === 0) {
    return part.min_count === 0 ? sum([]) : { status: "unknown", missing: [part.stands_for] };
  }
  return sum(pools.map((pool) => poolValue(pool.foods, pool.taken, code)));
}

export function bowlFigures(parts: readonly BowlPart[]): { values: NutrientValues; parts: NutrientValues[] } {
  const each = parts.map((part) => eachNutrient((code) => partValue(part, code)));
  return { values: eachNutrient((code) => sum(each.map((values) => values[code]))), parts: each };
}
