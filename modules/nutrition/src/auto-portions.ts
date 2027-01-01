// The portions that balance each person's day toward their targets (F3), worked out on each read. The rules are in
// `calc/portions.ts`; here what they need is read.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { AutoPortionsInput } from "@gramstock/nutrition-contract/inputs";
import type { AutoPortions, DayPortions } from "@gramstock/nutrition-contract/inputs";
import type { TargetNutrient } from "@gramstock/nutrition-contract/nutrients";
import type { IdentityForNutrition } from "@gramstock/nutrition-contract/ports";
import { DEFAULT_ON_TARGET_PERCENT } from "@gramstock/nutrition-contract/records";
import type { TargetRecord } from "@gramstock/nutrition-contract/records";
import type { PersonId } from "@gramstock/shared/ids";
import { balance } from "./calc/portions.ts";
import { parseInput, requirePermission } from "./support.ts";
import { targetsOn } from "./target-rows.ts";
import { valueMeals } from "./value-meals.ts";
import type { TreeDependencies } from "./tree.ts";

export interface AutoPortionDependencies extends TreeDependencies {
  readonly identity: IdentityForNutrition;
}

export function autoPortionOperations(deps: AutoPortionDependencies): Pick<Nutrition, "autoPortions"> {
  const { storage, identity } = deps;
  return {
    async autoPortions(context, raw): Promise<AutoPortions> {
      requirePermission(context, "nutrition:read");
      const input = parseInput(AutoPortionsInput, raw);
      const current = new Set((await identity.listPeople(context, {})).map((person) => person.id));
      const targets = await storage.transaction(async (tx) => {
        const found = new Map<PersonId, TargetRecord[]>();
        const percents = new Map<PersonId, number>();
        for (const row of await tx.listPersonSettings()) {
          // A4: someone with nutrition off has no automatic portions.
          if (row.tracking && current.has(row.person_id)) {
            found.set(row.person_id, await tx.listTargets(row.person_id));
            percents.set(row.person_id, row.on_target_percent);
          }
        }
        return { found, percents };
      });
      const amountsOn = (person: PersonId, date: AutoPortions["days"][number]["date"]): Partial<Record<TargetNutrient, number>> =>
        Object.fromEntries(targetsOn(targets.found.get(person) ?? [], date).map((target) => [target.code, target.amount]));
      // Only the days that can be balanced are worth reading the meals of.
      const asked = input.days.filter((day) => amountsOn(day.person_id, day.date).energy_kcal !== undefined);
      const valueOf = await valueMeals(deps, context, asked.flatMap((day) => day.meals.map((meal) => meal.served)));
      return {
        days: input.days.map((day): DayPortions => {
          const { person_id, date } = day;
          const amounts = amountsOn(person_id, date);
          if (amounts.energy_kcal === undefined) {
            return { status: "no_energy_target", person_id, date };
          }
          const result = balance(
            day.meals.map((meal) => ({ entry_id: meal.entry_id, grams: meal.grams, fixed: meal.fixed, share: meal.share, values: valueOf(meal.served).figures.values })),
            amounts,
            targets.percents.get(person_id) ?? DEFAULT_ON_TARGET_PERCENT,
            day.skipped_share,
          );
          if (result.status === "balanced") {
            return { status: "balanced", person_id, date, portions: [...result.grams].map(([entry_id, grams]) => ({ entry_id, grams })) };
          }
          return result.status === "no_energy_target" ? { status: result.status, person_id, date } : { status: result.status, person_id, date, lacking: [...result.lacking] };
        }),
      };
    },
  };
}
