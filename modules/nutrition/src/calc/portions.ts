// Automatic portions of one person's day (F3, docs/decisions/nutrition-and-planning.md, "How automatic portions are
// worked out"): the grams of the meals to size are chosen together so that the day comes as close as it can to the
// targets for kcal, protein, carbs and fat, kcal counting four times. A small pull towards an equal share of the
// energy settles what the targets leave open. With meal shares (F3a) the pull is towards each meal's share and counts
// much more. A skipped meal (F2a) lowers every target by its share. Missing values don't count towards the balance, and
// it is refused if they could add more than counts as on target at the grams it gives (E6).
import type { LackingMeal } from "@gramstock/nutrition-contract/inputs";
import { TARGET_NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { NutrientValues } from "@gramstock/nutrition-contract/values";
import type { FoodId, PlanEntryId } from "@gramstock/shared/ids";
import { couldAdd, missingOf } from "./figures.ts";

export interface PortionMeal {
  readonly entry_id: PlanEntryId;
  /** The grams saved; 0 for a meal that never had any. */
  readonly grams: number;
  readonly fixed: boolean;
  /** The part of the day this meal is given; null when the person has set no shares. */
  readonly share: number | null;
  /** Per 100 g. */
  readonly values: NutrientValues;
}

export type Balance =
  /** The meals that were sized; any other keeps its grams. */
  | { readonly status: "balanced"; readonly grams: ReadonlyMap<PlanEntryId, number> }
  | { readonly status: "no_energy_target" }
  | { readonly status: "unknown_value"; readonly lacking: readonly LackingMeal[] };

const WEIGHTS: Readonly<Record<TargetNutrient, number>> = { energy_kcal: 4, protein: 1, carbohydrate: 1, fat: 1 };
/** How hard an equal share of the energy pulls, when no shares are set. */
const EQUAL_WEIGHT = 0.01;
/** And a meal's own share, when they are: hard enough that the meals keep close to it. */
const SHARE_WEIGHT = 1;
/** A day with less than this left of it has nothing to balance. */
const NOTHING = 1e-9;
/** Floating-point noise must not push a value over a boundary it is on. */
const NOISE = 1e-6;
const STEP = 10;
/** Grams. */
const SETTLED = 0.001;
const MOST_ROUNDS = 10_000;

interface Sized {
  readonly entry_id: PlanEntryId;
  /** Per gram, for each nutrient with a target. */
  readonly per_gram: readonly number[];
  readonly energy: number;
  readonly share: number;
}

/** A target lowered for what was skipped; none when the whole day was. */
export function lowered(amount: number, skipped: number): number | undefined {
  return 1 - skipped <= NOTHING ? undefined : amount * (1 - skipped);
}

/** `onTargetPercent`: the person's own (I1), how much of a target may be missing. */
export function balance(meals: readonly PortionMeal[], targets: Partial<Readonly<Record<TargetNutrient, number>>>, onTargetPercent: number, skipped = 0): Balance {
  if (targets.energy_kcal === undefined) {
    return { status: "no_energy_target" };
  }
  const energy = lowered(targets.energy_kcal, skipped);
  if (energy === undefined) {
    return { status: "balanced", grams: new Map() };
  }
  const codes = TARGET_NUTRIENTS.filter((code) => targets[code] !== undefined);
  // Ordered by ID, so that the answer never depends on the order the meals came in.
  const ordered = meals.toSorted((a, b) => (a.entry_id < b.entry_id ? -1 : 1));
  const lackingMeals = (lacks: (meal: PortionMeal, code: TargetNutrient) => boolean): LackingMeal[] =>
    ordered.flatMap((meal): LackingMeal[] => {
      const found = codes.filter((code) => lacks(meal, code));
      const missing = [...new Set<FoodId>(found.flatMap((code) => missingOf(meal.values[code])))];
      return found.length === 0 ? [] : [{ entry_id: meal.entry_id, codes: found, missing }];
    });
  const incalculable = lackingMeals((meal, code) => meal.values[code].status === "unknown");
  if (incalculable.length > 0) {
    return { status: "unknown_value", lacking: incalculable };
  }
  const perGram = (meal: PortionMeal, code: TargetNutrient): number => {
    const value = meal.values[code];
    return value.status === "known" ? value.range.avg / 100 : 0;
  };
  const missingPerGram = (meal: PortionMeal, code: TargetNutrient): number => couldAdd(meal.values[code]) / 100;
  // A meal with no known energy can't be sized, and one that could have some mustn't be balanced around as if it had none.
  const blind = new Set(ordered.filter((meal) => !meal.fixed && meal.share !== 0 && perGram(meal, "energy_kcal") === 0 && missingPerGram(meal, "energy_kcal") > 0));
  /** The grams, or why not: what could be missing at these grams is more than counts as on target. */
  const checked = (grams: ReadonlyMap<PlanEntryId, number>): Balance => {
    const gramsOf = (meal: PortionMeal) => grams.get(meal.entry_id) ?? meal.grams;
    const over = new Set(
      codes.filter((code) => {
        const missing = ordered.reduce((total, meal) => total + missingPerGram(meal, code) * gramsOf(meal), 0);
        return missing * 100 - (targets[code] ?? 0) * (1 - skipped) * onTargetPercent > NOISE;
      }),
    );
    if (over.size === 0 && blind.size === 0) {
      return { status: "balanced", grams };
    }
    return { status: "unknown_value", lacking: lackingMeals((meal, code) => missingPerGram(meal, code) > 0 && (blind.has(meal) || (over.has(code) && gramsOf(meal) > 0))) };
  };
  const fixed = codes.map(() => 0);
  let fixedEnergy = 0;
  const sized: Sized[] = [];
  for (const meal of ordered) {
    const kcal = perGram(meal, "energy_kcal");
    // A meal with no energy can't be sized by it, and one with no share of the day is given none: each keeps what it had.
    if (meal.fixed || kcal === 0 || meal.share === 0) {
      for (const [index, code] of codes.entries()) {
        fixed[index] = (fixed[index] ?? 0) + perGram(meal, code) * meal.grams;
      }
      fixedEnergy += kcal * meal.grams;
    } else {
      sized.push({ entry_id: meal.entry_id, per_gram: codes.map((code) => perGram(meal, code)), energy: kcal, share: meal.share ?? 1 });
    }
  }
  const left = energy - fixedEnergy;
  if (left <= 0) {
    return checked(new Map(sized.map((meal) => [meal.entry_id, STEP])));
  }
  const weight = meals.some((meal) => meal.share !== null) ? SHARE_WEIGHT : EQUAL_WEIGHT;
  const whole = sized.reduce((total, meal) => total + meal.share, 0);
  const shares = sized.map((meal) => (left * (meal.share / whole)) / meal.energy);
  const grams = [...shares];
  // The sum of squares is convex, so each meal in turn is set to its own best with the others held. With them held it
  // is a parabola in that meal's grams, whose lowest point, not below 0, is the best.
  for (let round = 0; round < MOST_ROUNDS; round += 1) {
    let moved = 0;
    for (const [at, meal] of sized.entries()) {
      const share = shares[at] ?? 0;
      let slope = weight / share;
      let curve = weight / (share * share);
      for (const [index, code] of codes.entries()) {
        const target = (targets[code] ?? 0) * (1 - skipped);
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
  return checked(new Map(sized.map((meal, at) => [meal.entry_id, Math.max(STEP, Math.round((grams[at] ?? 0) / STEP) * STEP)])));
}
