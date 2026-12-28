// Automatic portions of one person's day (F3, docs/decisions/nutrition-and-planning.md, "How automatic portions are
// worked out"): the grams of the meals to size are chosen together so that the day comes as close as it can to the
// targets for kcal, protein, carbs and fat, kcal counting four times. A small pull towards an equal share of the
// energy settles what the targets leave open.
import type { LackingMeal } from "@gramstock/nutrition-contract/inputs";
import { TARGET_NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId, PlanEntryId } from "@gramstock/shared/ids";

export interface PortionMeal {
  readonly entry_id: PlanEntryId;
  /** The grams saved; 0 for a meal that never had any. */
  readonly grams: number;
  readonly fixed: boolean;
  /** Per 100 g. */
  readonly values: NutrientValues;
}

export type Balance =
  /** The meals that were sized; any other keeps its grams. */
  | { readonly status: "balanced"; readonly grams: ReadonlyMap<PlanEntryId, number> }
  | { readonly status: "no_energy_target" }
  | { readonly status: "unknown_value"; readonly lacking: readonly LackingMeal[] };

const WEIGHTS: Readonly<Record<TargetNutrient, number>> = { energy_kcal: 4, protein: 1, carbohydrate: 1, fat: 1 };
const SHARE_WEIGHT = 0.01;
const STEP = 10;
/** Grams. */
const SETTLED = 0.001;
const MOST_ROUNDS = 10_000;

interface Sized {
  readonly entry_id: PlanEntryId;
  /** Per gram, for each nutrient with a target. */
  readonly per_gram: readonly number[];
  readonly energy: number;
}

export function balance(meals: readonly PortionMeal[], targets: Partial<Readonly<Record<TargetNutrient, number>>>): Balance {
  const energy = targets.energy_kcal;
  if (energy === undefined) {
    return { status: "no_energy_target" };
  }
  const codes = TARGET_NUTRIENTS.filter((code) => targets[code] !== undefined);
  // Ordered by ID, so that the answer never depends on the order the meals came in.
  const ordered = meals.toSorted((a, b) => (a.entry_id < b.entry_id ? -1 : 1));
  const lacking = ordered.flatMap((meal): LackingMeal[] => {
    const unknown = codes.filter((code) => meal.values[code].status !== "known");
    const missing = [...new Set<FoodId>(unknown.flatMap((code) => {
      const value = meal.values[code];
      return value.status === "known" ? [] : value.missing;
    }))];
    return unknown.length === 0 ? [] : [{ entry_id: meal.entry_id, codes: unknown, missing }];
  });
  if (lacking.length > 0) {
    return { status: "unknown_value", lacking };
  }
  const perGram = (meal: PortionMeal, code: TargetNutrient): number => {
    const value = meal.values[code];
    return value.status === "known" ? value.range.avg / 100 : 0;
  };
  const fixed = codes.map(() => 0);
  let fixedEnergy = 0;
  const sized: Sized[] = [];
  for (const meal of ordered) {
    const kcal = perGram(meal, "energy_kcal");
    // A meal with no energy can't be sized by it: it keeps what it had.
    if (meal.fixed || kcal === 0) {
      for (const [index, code] of codes.entries()) {
        fixed[index] = (fixed[index] ?? 0) + perGram(meal, code) * meal.grams;
      }
      fixedEnergy += kcal * meal.grams;
    } else {
      sized.push({ entry_id: meal.entry_id, per_gram: codes.map((code) => perGram(meal, code)), energy: kcal });
    }
  }
  const left = energy - fixedEnergy;
  if (left <= 0) {
    return { status: "balanced", grams: new Map(sized.map((meal) => [meal.entry_id, STEP])) };
  }
  const shares = sized.map((meal) => left / sized.length / meal.energy);
  const grams = [...shares];
  // The sum of squares is convex, so each meal in turn is set to its own best with the others held. With them held it
  // is a parabola in that meal's grams, whose lowest point, not below 0, is the best.
  for (let round = 0; round < MOST_ROUNDS; round += 1) {
    let moved = 0;
    for (const [at, meal] of sized.entries()) {
      const share = shares[at] ?? 0;
      let slope = SHARE_WEIGHT / share;
      let curve = SHARE_WEIGHT / (share * share);
      for (const [index, code] of codes.entries()) {
        const target = targets[code] ?? 0;
        const own = (meal.per_gram[index] ?? 0) / target;
        const others = sized.reduce((total, other, place) => total + (place === at ? 0 : (other.per_gram[index] ?? 0) * (grams[place] ?? 0)), fixed[index] ?? 0);
        const miss = others / target - 1;
        slope -= WEIGHTS[code] * miss * own;
        curve += WEIGHTS[code] * own * own;
      }
      const best = Math.max(0, slope / curve);
      moved = Math.max(moved, Math.abs(best - (grams[at] ?? 0)));
      grams[at] = best;
    }
    if (moved <= SETTLED) {
      break;
    }
  }
  return { status: "balanced", grams: new Map(sized.map((meal, at) => [meal.entry_id, Math.max(STEP, Math.round((grams[at] ?? 0) / STEP) * STEP)])) };
}
