// Skipping a meal (F2a): eating it without logging it. Anyone who may plan says who skips. Nobody both eats and skips
// in one slot: a skip is refused for someone with a portion there, and every write of a portion ends the skip.
import type { Planner } from "@gramstock/planner-contract/api";
import { SkipInput } from "@gramstock/planner-contract/inputs";
import type { PlannerStorage, PlannerTransaction } from "@gramstock/planner-contract/storage";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { MealSlotId, PersonId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { publish } from "./events.ts";
import { fail, parseInput, requirePermission } from "./support.ts";

export interface SkipDependencies {
  readonly storage: PlannerStorage;
  readonly now: () => Timestamp;
  readonly todayOf: (context: RequestContext) => LocalDate;
  /** The people in the household now. */
  readonly currentPeople: (context: RequestContext) => Promise<readonly PersonId[]>;
}

/** Ends the skips of people who now have a portion in this slot of this day. */
export async function endSkips(tx: PlannerTransaction, date: LocalDate, slot: MealSlotId, people: readonly PersonId[]): Promise<void> {
  for (const person of people) {
    await tx.deleteSkip(date, slot, person);
  }
}

export function skipOperations(deps: SkipDependencies): Pick<Planner, "skipMeal" | "undoSkip"> {
  const { storage, now, todayOf, currentPeople } = deps;

  async function skippers(tx: PlannerTransaction, date: LocalDate, slot: MealSlotId): Promise<ReadonlySet<PersonId>> {
    return new Set((await tx.listSkips(date, date)).filter((row) => row.slot_id === slot).map((row) => row.person_id));
  }

  return {
    async skipMeal(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(SkipInput, raw);
      if (input.date < todayOf(context)) {
        fail({ code: "day_past" });
      }
      const current = await currentPeople(context);
      const unknown = input.people.find((person) => !current.includes(person));
      if (unknown !== undefined) {
        fail({ code: "person_not_found", person_id: unknown });
      }
      await storage.transaction(async (tx) => {
        if (!(await tx.listSlots()).some((slot) => slot.id === input.slot_id && slot.archived_at === null)) {
          fail({ code: "slot_not_found", slot_id: input.slot_id });
        }
        const there = (await tx.listEntries(input.date, input.date)).filter((entry) => entry.slot_id === input.slot_id);
        const eating = new Set((await tx.listPortions(there.map((entry) => entry.id))).map((portion) => portion.person_id));
        const eater = input.people.find((person) => eating.has(person));
        if (eater !== undefined) {
          fail({ code: "has_meal", person_id: eater });
        }
        const skipped = await skippers(tx, input.date, input.slot_id);
        const added = input.people.filter((person) => !skipped.has(person));
        if (added.length === 0) {
          return;
        }
        const stamp = now();
        for (const person_id of added) {
          await tx.insertSkip({ date: input.date, slot_id: input.slot_id, person_id, created_at: stamp, updated_at: stamp });
        }
        await publish(tx, stamp, { type: "planner.day.changed", subject: input.date, data: {} });
      });
    },

    async undoSkip(context, raw) {
      requirePermission(context, "planner:write");
      const input = parseInput(SkipInput, raw);
      if (input.date < todayOf(context)) {
        fail({ code: "day_past" });
      }
      await storage.transaction(async (tx) => {
        const skipped = await skippers(tx, input.date, input.slot_id);
        const ended = input.people.filter((person) => skipped.has(person));
        if (ended.length === 0) {
          return;
        }
        await endSkips(tx, input.date, input.slot_id, ended);
        await publish(tx, now(), { type: "planner.day.changed", subject: input.date, data: {} });
      });
    },
  };
}
