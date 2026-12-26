// F6: what the week's meals are for nutrition to add up. The plan says who eats what and how much; nutrition works out
// the figures. Days gone by aren't worked out: their nutrition is what was saved when they ended (F10).
import type { Served, TotalsInput } from "@gramstock/nutrition-contract/inputs";
import type { Totals } from "@gramstock/nutrition-contract/inputs";
import type { Mark, NutrientValue } from "@gramstock/nutrition-contract/values";
import type { WeekNutritionView } from "@gramstock/planner-contract/inputs";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import type { EntryRecord } from "@gramstock/planner-contract/records";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { addDays } from "@gramstock/shared/dates";
import type { LocalDate } from "@gramstock/shared/dates";
import type { FoodId, PersonId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { dishesOf, portionsOf } from "./plan.ts";
import type { Plan } from "./plan.ts";

interface Week {
  readonly nutrition: NutritionForPlanner;
  readonly plan: Plan;
  readonly start: LocalDate;
  readonly today: LocalDate;
  readonly removed: ReadonlySet<PersonId>;
  readonly tracking: readonly PersonId[];
}

/** What a meal serves: a food, or a dish's recipe, with the cook it came out of once there is one. */
function servedBy(plan: Plan, entry: EntryRecord): Served | null {
  if (entry.food_id !== null) {
    return { kind: "food", food_id: entry.food_id };
  }
  const dish = entry.batch_dish_id === null ? dishesOf(plan, entry.id)[0] : plan.dishes.get(entry.batch_dish_id);
  if (dish === undefined) {
    return null;
  }
  return dish.cook_id === null ? { kind: "recipe", recipe_id: dish.recipe_id } : { kind: "cook", cook_id: dish.cook_id, recipe_id: dish.recipe_id };
}

function missingIn(value: NutrientValue | Mark | null): readonly FoodId[] {
  return value !== null && "missing" in value ? value.missing : [];
}

/** Every food the figures name, so their names can be sent along. */
function namedIn(totals: Totals): FoodId[] {
  const named = [
    ...totals.days.flatMap((day) => [...Object.values(day.marks).flatMap(missingIn), ...Object.values(day.values).flatMap(missingIn), ...day.accuracy.generic]),
    ...totals.weeks.flatMap((week) => [
      ...Object.values(week.nutrients).flatMap((nutrient) => missingIn(nutrient.mark)),
      ...Object.values(week.per_day).flatMap(missingIn),
      ...week.ranged_by.map((cause) => cause.food_id),
      ...week.accuracy.generic,
      ...week.accuracy.assumed_density,
      ...week.accuracy.to_taste,
      ...week.estimated,
    ]),
  ];
  return [...new Set(named)];
}

export async function weekNutrition(context: RequestContext, week: Week): Promise<{ week: Omit<WeekNutritionView, "end" | "foods">; named: FoodId[] }> {
  const { nutrition, plan, start, today, removed, tracking } = week;
  const dates = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  const entries = [...plan.entries.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  const days: TotalsInput["days"] = tracking.flatMap((person_id) =>
    dates
      .filter((date) => date >= today)
      .flatMap((date) => {
        const meals = entries
          .filter((entry) => entry.date === date)
          .flatMap((entry) => {
            const served = servedBy(plan, entry);
            const portion = portionsOf(plan, entry, today, removed).find((row) => row.person_id === person_id);
            return served === null || portion === undefined ? [] : [{ entry_id: entry.id, served, grams: toNumber(portion.grams) }];
          });
        return meals.length === 0 ? [] : [{ person_id, date, meals }];
      }),
  );
  const totals = await nutrition.totals(context, { days });
  return {
    week: { start, reader: totals.reader, person_ids: [...tracking], not_saved: dates.filter((date) => date < today), days: totals.days, weeks: totals.weeks },
    named: namedIn(totals),
  };
}
