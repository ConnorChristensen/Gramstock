// Days that have ended (F10): the automatic portions are stored as they come to, and the day is handed over to be saved.
import type { Planner } from "@gramstock/planner-contract/api";
import { CooksToComeInput, DayInput, EntryIdInput } from "@gramstock/planner-contract/inputs";
import type { DayToSave } from "@gramstock/planner-contract/inputs";
import type { IdentityForPlanner, NutritionForPlanner } from "@gramstock/planner-contract/ports";
import type { PlannerStorage } from "@gramstock/planner-contract/storage";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { CookId, PersonId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { withAutomatic } from "./automatic.ts";
import { publish } from "./events.ts";
import { compareMeals, portionsOf, readPlan, servedBy } from "./plan.ts";
import { skippedOf } from "./shares.ts";
import { nextVersion, parseInput, requirePermission } from "./support.ts";

export interface DayDependencies {
  readonly storage: PlannerStorage;
  readonly identity: IdentityForPlanner;
  readonly nutrition: NutritionForPlanner | undefined;
  readonly now: () => Timestamp;
  readonly todayOf: (context: RequestContext) => LocalDate;
}

export function dayOperations(deps: DayDependencies): Pick<Planner, "settleDay" | "dayToSave" | "mealDay" | "cooksToCome"> {
  const { storage, identity, nutrition, now, todayOf } = deps;

  async function peopleOf(context: RequestContext) {
    const all = await identity.listPeople(context, { include_removed: true });
    return { all: all.map((person) => person.id), removed: new Set<PersonId>(all.filter((person) => person.archived_at !== null).map((person) => person.id)) };
  }

  return {
    async settleDay(context, raw) {
      requirePermission(context, "planner:write");
      const { date } = parseInput(DayInput, raw);
      const stored = await storage.transaction((tx) => readPlan(tx, date, date));
      const { removed } = await peopleOf(context);
      // As it was on the day itself: that is when its portions could still be worked out (F3).
      const sized = await withAutomatic({ storage, nutrition, today: date, removed }, context, stored, date, date);
      const grams = new Map(sized.portions.map((row) => [`${row.entry_id} ${row.person_id}`, row.grams]));
      await storage.transaction(async (tx) => {
        const stamp = now();
        let changed = false;
        for (const entry of await tx.listEntries(date, date)) {
          const before = await tx.listPortions([entry.id]);
          const next = before.map((row) => {
            const to = row.origin === "auto" ? grams.get(`${row.entry_id} ${row.person_id}`) : undefined;
            return to === undefined || to === row.grams ? row : { ...row, grams: to, updated_at: nextVersion(stamp, row.updated_at) };
          });
          if (next.some((row, at) => row !== before[at])) {
            await tx.updateEntry({ ...entry, updated_at: nextVersion(stamp, entry.updated_at) });
            await tx.setPortions(entry.id, next);
            changed = true;
          }
        }
        if (changed) {
          await publish(tx, stamp, { type: "planner.day.changed", subject: date, data: {} });
        }
      });
    },

    async dayToSave(context, raw): Promise<DayToSave> {
      requirePermission(context, "planner:read");
      const { date } = parseInput(DayInput, raw);
      const plan = await storage.transaction((tx) => readPlan(tx, date, date));
      const { all, removed } = await peopleOf(context);
      const today = todayOf(context);
      const entries = [...plan.entries.values()]
        .filter((entry) => entry.date === date)
        .sort((a, b) => compareMeals(plan, a, b))
        .flatMap((entry) => {
          const served = servedBy(plan, entry);
          const portions = portionsOf(plan, entry, today, removed).flatMap((row) => (row.grams === 0 ? [] : [{ person_id: row.person_id, grams: toNumber(row.grams), plate_weighed: row.plate_weighed }]));
          return served === null ? [] : [{ entry_id: entry.id, served, portions }];
        });
      return { entries, skipped: all.map((person_id) => ({ person_id, ...skippedOf(plan, date, person_id) })) };
    },

    async mealDay(context, raw) {
      requirePermission(context, "planner:read");
      const input = parseInput(EntryIdInput, raw);
      return (await storage.transaction((tx) => tx.getEntry(input.id)))?.date ?? null;
    },

    async cooksToCome(context, raw) {
      requirePermission(context, "planner:read");
      const { from, among } = parseInput(CooksToComeInput, raw);
      return storage.transaction(async (tx) => {
        const found: CookId[] = [];
        for (const cook of new Set(among)) {
          const dish = await tx.getDishByCook(cook);
          if (dish === null) {
            continue;
          }
          const entries = [await tx.getEntry(dish.entry_id), ...(await tx.listEntriesEating([dish.id]))];
          if (entries.some((entry) => entry !== null && entry.date >= from)) {
            found.push(cook);
          }
        }
        return found;
      });
    },
  };
}
