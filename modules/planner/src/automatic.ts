// Automatic portions (F3): worked out each time the plan is read, and put in place of the grams stored, so that batch
// sizes, the stock check and the week's figures need know nothing of them. Nutrition does the working out; here it is
// told what each person eats on each day that has one.
import type { AutoPortionsInput } from "@gramstock/nutrition-contract/inputs";
import type { NutritionForPlanner } from "@gramstock/planner-contract/ports";
import type { PlannerStorage } from "@gramstock/planner-contract/storage";
import { gram } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { LocalDate } from "@gramstock/shared/dates";
import type { PersonId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { canBeSized, mergePlans, portionsOf, readPlan, servedBy } from "./plan.ts";
import type { Plan } from "./plan.ts";

export interface Automatic {
  readonly storage: PlannerStorage;
  /** Without it the stored grams are used. */
  readonly nutrition: NutritionForPlanner | undefined;
  readonly today: LocalDate;
  readonly removed: ReadonlySet<PersonId>;
}

type Day = AutoPortionsInput["days"][number];

/** A person's meals on a day, those with an automatic portion that can be sized left open. */
export function mealsOf(plan: Plan, date: LocalDate, person: PersonId, today: LocalDate, removed: ReadonlySet<PersonId>): Day["meals"] {
  return [...plan.entries.values()]
    .filter((entry) => entry.date === date)
    .flatMap((entry) => {
      const served = servedBy(plan, entry);
      const portion = portionsOf(plan, entry, today, removed).find((row) => row.person_id === person);
      return served === null || portion === undefined ? [] : [{ entry_id: entry.id, served, grams: toNumber(portion.grams), fixed: portion.origin !== "auto" || !canBeSized(plan, entry) }];
    });
}

/**
 * The plan with each automatic portion from today on as it comes to now. `plan` was read for the days `from` to `to`:
 * a meal outside them with such a portion, as leftovers next week are, has its whole day read too. A day that can't be
 * balanced keeps the grams stored. Call it outside any transaction.
 */
export async function withAutomatic(automatic: Automatic, context: RequestContext, plan: Plan, from: LocalDate, to: LocalDate): Promise<Plan> {
  const { storage, nutrition, today, removed } = automatic;
  if (nutrition === undefined) {
    return plan;
  }
  const open = [...plan.entries.values()].flatMap((entry) =>
    entry.date < today || !canBeSized(plan, entry) ? [] : portionsOf(plan, entry, today, removed).flatMap((portion) => (portion.origin === "auto" ? [{ date: entry.date, person: portion.person_id }] : [])),
  );
  if (open.length === 0) {
    return plan;
  }
  let whole = plan;
  for (const date of new Set(open.map((each) => each.date))) {
    if (date < from || date > to) {
      whole = mergePlans(whole, await storage.transaction((tx) => readPlan(tx, date, date)));
    }
  }
  const days = [...new Map(open.map((each) => [`${each.date} ${each.person}`, each])).values()].map(
    ({ date, person }): Day => ({ person_id: person, date, meals: mealsOf(whole, date, person, today, removed) }),
  );
  const sized = new Map(
    (await nutrition.autoPortions(context, { days })).days.flatMap((day) =>
      day.status === "balanced" ? day.portions.map((portion) => [`${portion.entry_id} ${day.person_id}`, gram.of(portion.grams)] as const) : [],
    ),
  );
  return { ...whole, portions: whole.portions.map((row) => ({ ...row, grams: sized.get(`${row.entry_id} ${row.person_id}`) ?? row.grams })) };
}
