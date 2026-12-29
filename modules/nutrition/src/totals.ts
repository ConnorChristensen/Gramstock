// What each person's planned days and week add up to, against their targets (F6, F6a, F11). Worked out on each read.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { TotalsInput } from "@gramstock/nutrition-contract/inputs";
import type { DayTotals, MealCause, Served, Target, Totals, WeekTotals } from "@gramstock/nutrition-contract/inputs";
import { TARGET_NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { IdentityForNutrition } from "@gramstock/nutrition-contract/ports";
import { DEFAULT_CLOSE_PERCENT, DEFAULT_ON_TARGET_PERCENT } from "@gramstock/nutrition-contract/records";
import type { PersonSettingsRecord, TargetRecord } from "@gramstock/nutrition-contract/records";
import type { Mark, NutrientValue, ValueRange } from "@gramstock/nutrition-contract/values";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import type { FoodId, PersonId, RecipeId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { eachNutrient, rounded, roundedAll, roundedNumber } from "./calc/figures.ts";
import { flagsOf } from "./calc/flags.ts";
import type { FlagDay } from "./calc/flags.ts";
import { judge } from "./calc/judge.ts";
import { lowered } from "./calc/portions.ts";
import { addSpreads, mergeAccuracy, nothingKnown, recipeFigures, scaledValue, widthOf } from "./calc/recipe.ts";
import type { Figures } from "./calc/recipe.ts";
import { sum } from "./calc/sum.ts";
import { mixOf, perDay, weekNutrient } from "./calc/week.ts";
import type { WeekDayValues } from "./calc/week.ts";
import { savedFigures } from "./cooks.ts";
import { viaRecipes } from "./recipes-access.ts";
import { requireTracking, usualEnergyUnit } from "./settings.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { limitsOn, targetsOn } from "./target-rows.ts";
import { linesOf, openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

export interface TotalsDependencies extends TreeDependencies {
  readonly identity: IdentityForNutrition;
}

interface Valued {
  readonly figures: Figures;
  /** Its own dish, when the finished weight behind it is estimated (F11). */
  readonly estimated: FoodId | null;
}

/** The figures per 100 of everything the meals serve, each read once. */
export async function valueMeals(deps: TreeDependencies, context: RequestContext, served: readonly Served[]): Promise<(item: Served) => Valued> {
  const { recipes } = deps;
  const tree = openTree(deps, context);
  const foods = served.flatMap((item) => (item.kind === "food" ? [item.food_id] : []));
  const views = new Map<RecipeId, Awaited<ReturnType<NonNullable<typeof recipes>["getRecipe"]>>>();
  for (const item of served) {
    if (item.kind === "food" || item.kind === "lines" || views.has(item.recipe_id)) {
      continue;
    }
    if (recipes === null) {
      return fail({ code: "recipe_not_found", recipe_id: item.recipe_id });
    }
    views.set(item.recipe_id, await viaRecipes(() => recipes.getRecipe(context, { id: item.recipe_id })));
  }
  // D12: a batch counts as it was cooked, where that was kept.
  const cooked = await savedFigures(deps.storage, served.flatMap((item) => (item.kind === "cook" ? [item.cook_id] : [])));
  // A deleted recipe still says what it held: what was cooked from it is still eaten.
  const lines = new Map([...views].map(([id, view]) => [id, linesOf({ ...view, recipe: { ...view.recipe, archived_at: null } })]));
  const loose = served.flatMap((item) => (item.kind === "lines" ? item.lines : []));
  await tree.load([...foods, ...[...[...lines.values()].flat(), ...loose].map((line) => line.food_id)]);
  const byRecipe = new Map<RecipeId, Valued>();
  for (const [id, view] of views) {
    const held = lines.get(id) ?? [];
    const finished = view.finished.weight_g;
    if (held.length === 0 || finished === null) {
      byRecipe.set(id, { figures: nothingKnown(view.recipe.output_food_id), estimated: null });
      continue;
    }
    const figures = recipeFigures(
      held.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })),
      toNumber(finished),
      view.finished.estimated,
    );
    byRecipe.set(id, { figures, estimated: figures.accuracy.weight_estimated ? view.recipe.output_food_id : null });
  }
  return (item) => {
    if (item.kind === "food") {
      const figures = tree.figures(item.food_id);
      return { figures, estimated: figures.accuracy.weight_estimated ? item.food_id : null };
    }
    if (item.kind === "lines") {
      // A bowl has no weighed weight: what goes in is what it makes.
      const figures = recipeFigures(item.lines.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })), item.finished_g, true);
      return { figures, estimated: null };
    }
    const live = byRecipe.get(item.recipe_id) ?? fail({ code: "recipe_not_found", recipe_id: item.recipe_id });
    const saved = item.kind === "cook" ? cooked.get(item.cook_id) : undefined;
    if (saved === undefined) {
      return live;
    }
    // A batch from before food groups were kept counts them as its recipe has them now.
    const figures = { ...saved, group: saved.group ?? live.figures.group, guessed: saved.group === undefined ? live.figures.guessed : (saved.guessed ?? []) };
    return { figures, estimated: saved.accuracy.weight_estimated ? (views.get(item.recipe_id)?.recipe.output_food_id ?? null) : null };
  };
}

/** What is gathered of a person's days, for the week. */
interface Gathered {
  readonly days: (WeekDayValues & { readonly skipped: boolean })[];
  readonly accuracy: DayTotals["accuracy"][];
  readonly estimated: Set<FoodId>;
  readonly ranged: Map<FoodId, Record<NutrientCode, number>>;
  readonly flagged: FlagDay[];
  skipped: number;
  skippedDays: number;
}

const roundedRange = (range: ValueRange | null): ValueRange | null => (range === null ? null : { min: roundedNumber(range.min), avg: roundedNumber(range.avg), max: roundedNumber(range.max) });
const roundedOrNull = (number: number | null): number | null => (number === null ? null : roundedNumber(number));

/** A day's targets, lowered for what was skipped of it (F2a). */
function targetAmounts(targets: readonly Target[], skipped: number): Partial<Record<TargetNutrient, number>> {
  const amounts: Partial<Record<TargetNutrient, number>> = {};
  for (const target of targets) {
    const amount = lowered(target.amount, skipped);
    if (amount !== undefined) {
      amounts[target.code] = amount;
    }
  }
  return amounts;
}

export function totalsOperations(deps: TotalsDependencies): Pick<Nutrition, "totals"> {
  const { storage, identity } = deps;
  return {
    async totals(context, raw): Promise<Totals> {
      requirePermission(context, "nutrition:read");
      const input = parseInput(TotalsInput, raw);
      await requireTracking(storage, context);
      const current = new Set((await identity.listPeople(context, {})).map((person) => person.id));
      const usual = await usualEnergyUnit(identity, context);
      const stored = await storage.transaction(async (tx) => {
        const settings = new Map<PersonId, PersonSettingsRecord>();
        const targets = new Map<PersonId, TargetRecord[]>();
        for (const row of await tx.listPersonSettings()) {
          // A4: someone with nutrition off shows nothing.
          if (row.tracking && current.has(row.person_id)) {
            settings.set(row.person_id, row);
            targets.set(row.person_id, await tx.listTargets(row.person_id));
          }
        }
        return { settings, targets };
      });
      const asked = input.days.filter((day) => stored.settings.has(day.person_id));
      const valueOf = await valueMeals(deps, context, asked.flatMap((day) => day.meals.map((meal) => meal.served)));

      const people = new Map<PersonId, Gathered>();
      const days = asked.map((day): DayTotals => {
        const settings = stored.settings.get(day.person_id);
        const person: Gathered = people.get(day.person_id) ?? { days: [], accuracy: [], estimated: new Set(), ranged: new Map(), flagged: [], skipped: 0, skippedDays: 0 };
        people.set(day.person_id, person);
        person.skipped += day.skipped_meals;
        const skipped = day.skipped_share > 0 || day.skipped_meals > 0;
        person.skippedDays += skipped ? 1 : 0;
        const meals = day.meals.map((meal) => {
          const { figures, estimated } = valueOf(meal.served);
          if (estimated !== null) {
            person.estimated.add(estimated);
          }
          addSpreads(person.ranged, figures.spreads, meal.grams / 100);
          return { entry_id: meal.entry_id, accuracy: figures.accuracy, group: scaledValue(figures.group, meal.grams / 100), guessed: figures.guessed, values: eachNutrient((code): NutrientValue => scaledValue(figures.values[code], meal.grams / 100)) };
        });
        const values = eachNutrient((code) => sum(meals.map((meal) => meal.values[code])));
        const targets = targetAmounts(targetsOn(stored.targets.get(day.person_id) ?? [], day.date), day.skipped_share);
        const marks: Partial<Record<TargetNutrient, Mark>> = {};
        for (const code of TARGET_NUTRIENTS) {
          const amount = targets[code];
          // A day with nothing planned says nothing.
          if (amount !== undefined && settings !== undefined && meals.length > 0) {
            marks[code] = judge(values[code], amount, "target", settings);
          }
        }
        const accuracy = mergeAccuracy(meals.map((meal) => meal.accuracy));
        const group = sum(meals.map((meal) => meal.group));
        if (meals.length > 0) {
          const limits = Object.fromEntries(limitsOn(stored.targets.get(day.person_id) ?? [], day.date).map((limit) => [limit.code, limit.amount]));
          person.flagged.push({ values, group, guessed: [...new Set(meals.flatMap((meal) => meal.guessed))], limits, skipped });
          person.days.push({ date: day.date, values, targets, skipped });
          person.accuracy.push(accuracy);
        }
        const causes = meals.flatMap((meal): MealCause[] => {
          const ranged = NutrientCode.options.filter((code) => widthOf(meal.values[code]) > 0);
          const lacking = NutrientCode.options.filter((code) => meal.values[code].status !== "known");
          return ranged.length === 0 && lacking.length === 0 ? [] : [{ entry_id: meal.entry_id, ranged, lacking }];
        });
        return { person_id: day.person_id, date: day.date, values: roundedAll(values), fruit_veg: rounded(group), marks, accuracy, causes };
      });

      // A week is of the days with a meal: skipped meals alone make none.
      const planned = [...people].filter(([, person]) => person.days.length > 0);
      const weeks = planned.map(([person_id, person]): WeekTotals => {
        const percents = stored.settings.get(person_id) ?? { on_target_percent: DEFAULT_ON_TARGET_PERCENT, close_percent: DEFAULT_CLOSE_PERCENT };
        const of = (code: TargetNutrient) => weekNutrient(code, person.days, percents);
        const nutrients = { energy_kcal: of("energy_kcal"), protein: of("protein"), carbohydrate: of("carbohydrate"), fat: of("fat") };
        const planned = mixOf(nutrients.protein.average?.avg ?? null, nutrients.carbohydrate.average?.avg ?? null, nutrients.fat.average?.avg ?? null);
        const aimed = mixOf(nutrients.protein.average_target, nutrients.carbohydrate.average_target, nutrients.fat.average_target);
        for (const code of TARGET_NUTRIENTS) {
          const week = nutrients[code];
          nutrients[code] = { ...week, total: roundedRange(week.total), average: roundedRange(week.average), average_target: roundedOrNull(week.average_target) };
        }
        const whole = person.days.filter((day) => !day.skipped).map((day) => day.values);
        return {
          person_id,
          nutrients,
          per_day: whole.length === 0 ? null : roundedAll(eachNutrient((code) => perDay(whole, code))),
          flags: flagsOf(person.flagged).map((flag) => ({ ...flag, limit: roundedNumber(flag.limit), value: roundedRange(flag.value) })),
          skipped_days: person.skippedDays,
          mix: { planned, target: aimed },
          ranged_by: [...person.ranged]
            .map(([food_id, spread]) => ({ food_id, adds: eachNutrient((code) => roundedNumber(spread[code])) }))
            .filter((cause) => Object.values(cause.adds).some((add) => add > 0))
            .sort((a, b) => b.adds.energy_kcal - a.adds.energy_kcal || (a.food_id < b.food_id ? -1 : 1)),
          accuracy: mergeAccuracy(person.accuracy),
          estimated: [...person.estimated],
          skipped_meals: person.skipped,
        };
      });

      const reader = stored.settings.get(context.person);
      return {
        reader: {
          energy_unit: reader?.energy_unit ?? usual,
          on_target_percent: reader?.on_target_percent ?? DEFAULT_ON_TARGET_PERCENT,
          close_percent: reader?.close_percent ?? DEFAULT_CLOSE_PERCENT,
        },
        days,
        weeks,
      };
    },
  };
}
