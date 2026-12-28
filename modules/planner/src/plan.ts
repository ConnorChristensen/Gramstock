// What is worked out from the plan's rows: the order meals are eaten in, a batch's size (F4), and who of a meal's
// eaters is still in the household (A2).
import type { Served } from "@gramstock/nutrition-contract/inputs";
import type { DishRecord, EntryRecord, PortionRecord, SkipRecord, SlotRecord, SlotShareRecord } from "@gramstock/planner-contract/records";
import type { PlannerTransaction } from "@gramstock/planner-contract/storage";
import { Grams } from "@gramstock/shared/amounts/gram";
import type { LocalDate } from "@gramstock/shared/dates";
import type { PersonId, PlanDishId, PlanEntryId } from "@gramstock/shared/ids";

/** The rows of some meals and everything that bears on them. */
export interface Plan {
  readonly slots: ReadonlyMap<string, SlotRecord>;
  readonly entries: ReadonlyMap<PlanEntryId, EntryRecord>;
  readonly dishes: ReadonlyMap<PlanDishId, DishRecord>;
  readonly portions: readonly PortionRecord[];
  /** F2a: of the days read. */
  readonly skips: readonly SkipRecord[];
  /** F3a: everyone's. */
  readonly shares: readonly SlotShareRecord[];
}

/** Negative if `a` is eaten before `b`: by date, then the slot's row, then the order within it. */
export function compareMeals(plan: Pick<Plan, "slots">, a: EntryRecord, b: EntryRecord): number {
  const row = (entry: EntryRecord): number => plan.slots.get(entry.slot_id)?.position ?? 0;
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  return row(a) - row(b) || a.position - b.position || (a.id < b.id ? -1 : 1);
}

/**
 * The meals dated in the range, those they are eaten from, and those eaten from them, with their dishes and portions,
 * the range's skips and everyone's shares.
 */
export async function readPlan(tx: PlannerTransaction, from: LocalDate, to: LocalDate): Promise<Plan> {
  const entries = new Map((await tx.listEntries(from, to)).map((entry) => [entry.id, entry]));
  for (const entry of [...entries.values()]) {
    const dish = entry.batch_dish_id === null ? null : await tx.getDish(entry.batch_dish_id);
    const source = dish === null ? null : await tx.getEntry(dish.entry_id);
    if (source !== null) {
      entries.set(source.id, source);
    }
  }
  const cooked = await tx.listDishes([...entries.keys()]);
  for (const eater of await tx.listEntriesEating(cooked.map((dish) => dish.id))) {
    entries.set(eater.id, eater);
  }
  const slots = new Map<string, SlotRecord>((await tx.listSlots()).map((slot) => [slot.id, slot]));
  return { slots, entries, dishes: new Map(cooked.map((dish) => [dish.id, dish])), portions: await tx.listPortions([...entries.keys()]), skips: await tx.listSkips(from, to), shares: await tx.listSlotShares() };
}

/** The dishes a `cook` entry cooks. */
export function dishesOf(plan: Plan, entry: PlanEntryId): DishRecord[] {
  return [...plan.dishes.values()].filter((dish) => dish.entry_id === entry);
}

/** Cooked or eaten. */
export function isDone(plan: Plan, entry: EntryRecord): boolean {
  return entry.done_at !== null || dishesOf(plan, entry.id).some((dish) => dish.cook_id !== null);
}

/** What a meal serves: a food, or a dish's recipe, with the cook it came out of once there is one. */
export function servedBy(plan: Plan, entry: EntryRecord): Served | null {
  if (entry.food_id !== null) {
    return { kind: "food", food_id: entry.food_id };
  }
  const dish = entry.batch_dish_id === null ? dishesOf(plan, entry.id)[0] : plan.dishes.get(entry.batch_dish_id);
  if (dish === undefined) {
    return null;
  }
  return dish.cook_id === null ? { kind: "recipe", recipe_id: dish.recipe_id } : { kind: "cook", cook_id: dish.cook_id, recipe_id: dish.recipe_id };
}

/** F3: whether a meal's portions can be automatic: a recipe still to be cooked, or leftovers of a batch that is. */
export function canBeSized(plan: Plan, entry: EntryRecord): boolean {
  if (entry.kind === "food" || isDone(plan, entry)) {
    return false;
  }
  return entry.batch_dish_id === null || plan.dishes.get(entry.batch_dish_id)?.cook_id === null;
}

/** Two reads of the plan as one. */
export function mergePlans(a: Plan, b: Plan): Plan {
  const portions = new Map([...a.portions, ...b.portions].map((row) => [`${row.entry_id} ${row.person_id}`, row]));
  const skips = new Map([...a.skips, ...b.skips].map((row) => [`${row.date} ${row.slot_id} ${row.person_id}`, row]));
  return {
    slots: new Map([...a.slots, ...b.slots]),
    entries: new Map([...a.entries, ...b.entries]),
    dishes: new Map([...a.dishes, ...b.dishes]),
    portions: [...portions.values()],
    skips: [...skips.values()],
    shares: b.shares,
  };
}

/** A2: the portions of a meal; those of removed people are left out of a meal still to come. */
export function portionsOf(plan: Plan, entry: EntryRecord, today: LocalDate, removed: ReadonlySet<PersonId>): PortionRecord[] {
  const upcoming = entry.date >= today && !isDone(plan, entry);
  return plan.portions.filter((portion) => portion.entry_id === entry.id && !(upcoming && removed.has(portion.person_id)));
}

/** The grams of the portions that are of a dish: the cook's own, and those of the meals eaten from it. */
export function eatenOf(plan: Plan, dish: DishRecord, today: LocalDate, removed: ReadonlySet<PersonId>): { readonly own: Grams; readonly later: Grams } {
  let own = 0;
  let later = 0;
  for (const entry of plan.entries.values()) {
    for (const portion of portionsOf(plan, entry, today, removed)) {
      if (portion.dish_id === dish.id) {
        own += portion.grams;
      } else if (entry.batch_dish_id === dish.id) {
        later += portion.grams;
      }
    }
  }
  return { own: Grams.parse(own), later: Grams.parse(later) };
}

/** F4: the cook's own portions, and the extra, which later meals eat from first: more than it, and the batch grows. */
export function batchOf(plan: Plan, dish: DishRecord, today: LocalDate, removed: ReadonlySet<PersonId>): Grams {
  const { own, later } = eatenOf(plan, dish, today, removed);
  return Grams.parse(own + Math.max(dish.extra_g, later));
}
