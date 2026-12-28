// What a person's meal shares (F3a) and skipped meals (F2a) come to on a day. Only the slots there are now count: a
// removed slot's share is left out and the others are scaled up, and a skip in it counts for nothing.
import type { SlotRecord } from "@gramstock/planner-contract/records";
import type { LocalDate } from "@gramstock/shared/dates";
import type { MealSlotId, PersonId } from "@gramstock/shared/ids";
import type { Plan } from "./plan.ts";

function liveSlots(plan: Pick<Plan, "slots">): SlotRecord[] {
  return [...plan.slots.values()].filter((slot) => slot.archived_at === null).sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));
}

/** The person's rows of the slots there are, and what they add up to: 0 when they have no shares. */
function rowsOf(plan: Pick<Plan, "slots" | "shares">, person: PersonId) {
  const slots = liveSlots(plan);
  const percents = new Map<MealSlotId, number>(plan.shares.filter((row) => row.person_id === person).map((row) => [row.slot_id, row.percent]));
  const total = slots.reduce((sum, slot) => sum + (percents.get(slot.id) ?? 0), 0);
  return { slots, percents, total };
}

/** Each slot's part of the person's day, adding up to 1; null when they have set no shares. */
export function sharesOf(plan: Pick<Plan, "slots" | "shares">, person: PersonId): ReadonlyMap<MealSlotId, number> | null {
  const { slots, percents, total } = rowsOf(plan, person);
  return total === 0 ? null : new Map(slots.map((slot) => [slot.id, (percents.get(slot.id) ?? 0) / total]));
}

/**
 * The shares as whole percentages adding up to 100, for settings: after a slot was removed, the others scaled up, the
 * largest remainders rounded up first. Null for a slot with none, and for all of them when the person has no shares.
 */
export function shownShares(plan: Pick<Plan, "slots" | "shares">, person: PersonId): { slot_id: MealSlotId; percent: number | null }[] {
  const { slots, percents, total } = rowsOf(plan, person);
  const exact = slots.flatMap((slot) => {
    const percent = percents.get(slot.id);
    return total === 0 || percent === undefined ? [] : [{ slot_id: slot.id, value: (percent * 100) / total }];
  });
  const whole = new Map(exact.map((row) => [row.slot_id, Math.floor(row.value)]));
  let left = exact.length === 0 ? 0 : 100 - [...whole.values()].reduce((sum, value) => sum + value, 0);
  for (const row of exact.toSorted((a, b) => (b.value % 1) - (a.value % 1))) {
    if (left > 0) {
      whole.set(row.slot_id, (whole.get(row.slot_id) ?? 0) + 1);
      left -= 1;
    }
  }
  return slots.map((slot) => ({ slot_id: slot.id, percent: whole.get(slot.id) ?? null }));
}

/**
 * F2a: how much of the person's day is skipped, from 0 to 1, and how many meals that is. With no shares set, each
 * meal of the day is an equal part of it. `ended` names a slot whose skip is about to end.
 */
export function skippedOf(plan: Pick<Plan, "slots" | "shares" | "skips">, date: LocalDate, person: PersonId, ended: MealSlotId | null = null): { readonly skipped_share: number; readonly skipped_meals: number } {
  const { slots, percents, total } = rowsOf(plan, person);
  const skipped = new Set<MealSlotId>(plan.skips.filter((row) => row.date === date && row.person_id === person && row.slot_id !== ended).map((row) => row.slot_id));
  const meals = slots.filter((slot) => skipped.has(slot.id));
  const share = total === 0 ? meals.length / Math.max(1, slots.length) : meals.reduce((sum, slot) => sum + (percents.get(slot.id) ?? 0), 0) / total;
  return { skipped_share: share, skipped_meals: meals.length };
}
