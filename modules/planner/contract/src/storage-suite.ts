// The storage test suite every planner adapter must pass (ERD section 2). It is a list of named tests that need no
// test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { Grams } from "@gramstock/shared/amounts/gram";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { CookId, EventId, FoodId, MealSlotId, newId, PersonId, PlanDishId, PlanEntryId, RecipeId } from "@gramstock/shared/ids";
import { SlotName } from "./records.ts";
import type { DishRecord, EntryRecord, PortionRecord, SlotRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { PlannerStorage } from "./storage.ts";

export class SuiteFailure extends Error {
  constructor(what: string) {
    super(what);
    this.name = "SuiteFailure";
  }
}

export interface StorageTest {
  readonly name: string;
  readonly run: () => Promise<void>;
}

function check(condition: boolean, what: string): void {
  if (!condition) {
    throw new SuiteFailure(what);
  }
}

/** Plain data (rows, arrays of rows) compared by content, whatever the order of a row's fields. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === "object" && inner !== null && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner,
  );
}

function expectData(actual: unknown, expected: unknown, what: string): void {
  check(canonical(actual) === canonical(expected), `${what}: expected ${canonical(expected)}, got ${canonical(actual)}`);
}

async function expectThrows(work: () => Promise<unknown>, kind: abstract new (...args: never[]) => Error, what: string): Promise<void> {
  try {
    await work();
  } catch (error) {
    check(error instanceof kind, `${what}: threw ${String(error)} instead of ${kind.name}`);
    return;
  }
  throw new SuiteFailure(`${what}: did not throw`);
}

const T1 = Timestamp.parse("2026-01-01T10:00:00.000Z");
const T2 = Timestamp.parse("2026-01-01T11:00:00.000Z");
const MONDAY = LocalDate.parse("2026-01-05");
const TUESDAY = LocalDate.parse("2026-01-06");
const stamps = { created_at: T1, updated_at: T1 };

function slot(name: string): SlotRecord {
  return { id: newId(MealSlotId), name: SlotName.parse(name), position: 0, archived_at: null, ...stamps };
}

function entry(slot_id: SlotRecord["id"], date = MONDAY): EntryRecord {
  return { id: newId(PlanEntryId), date, slot_id, position: 0, kind: "cook", batch_dish_id: null, food_id: null, done_at: null, eaten_id: null, ...stamps };
}

function dish(of: EntryRecord): DishRecord {
  return { id: newId(PlanDishId), entry_id: of.id, recipe_id: newId(RecipeId), extra_g: Grams.parse(0), cook_id: null, ...stamps };
}

function portion(of: EntryRecord): PortionRecord {
  return { entry_id: of.id, person_id: newId(PersonId), dish_id: null, grams: Grams.parse(300_000), origin: "manual", plate_weighed: false, ...stamps };
}

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "planner.day.changed", subject: "2026-01-05", data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => PlannerStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: PlannerStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("there is one settings row; slots and usual portions are read and changed", async (storage) => {
    const settings = { week_start: "mon" as const, ...stamps };
    await expectThrows(() => storage.transaction((tx) => tx.updateSettings(settings)), StorageNotFound, "missing settings");
    await storage.transaction((tx) => tx.insertSettings(settings));
    await expectThrows(() => storage.transaction((tx) => tx.insertSettings(settings)), StorageConflict, "second settings");
    await storage.transaction((tx) => tx.updateSettings({ ...settings, week_start: "sun", updated_at: T2 }));
    expectData(await storage.transaction((tx) => tx.getSettings()), { ...settings, week_start: "sun", updated_at: T2 }, "settings");

    const row = slot("Test Dinner");
    await storage.transaction((tx) => tx.insertSlot(row));
    await storage.transaction((tx) => tx.updateSlot({ ...row, archived_at: T2 }));
    expectData(await storage.transaction((tx) => tx.listSlots()), [{ ...row, archived_at: T2 }], "slots");

    const person = { person_id: newId(PersonId), default_portion_g: Grams.parse(1000), ...stamps };
    await storage.transaction((tx) => tx.putPersonSettings(person));
    await storage.transaction((tx) => tx.putPersonSettings({ ...person, default_portion_g: null }));
    expectData(await storage.transaction((tx) => tx.listPersonSettings()), [{ ...person, default_portion_g: null }], "usual portions");
  });

  add("entries are read by date and batch, and take their dishes and portions with them", async (storage) => {
    const row = slot("Test Dinner");
    const cooked = entry(row.id);
    const made = dish(cooked);
    const eater: EntryRecord = { ...entry(row.id, TUESDAY), kind: "from_batch", batch_dish_id: made.id };
    const food: EntryRecord = { ...entry(row.id, TUESDAY), kind: "food", food_id: newId(FoodId) };
    const [first, second]: [PortionRecord, PortionRecord] = [portion(cooked), { ...portion(cooked), plate_weighed: true }];
    await storage.transaction(async (tx) => {
      await tx.insertSlot(row);
      await tx.insertEntry(cooked);
      await tx.insertDish(made);
      await tx.insertEntry(eater);
      await tx.insertEntry(food);
      await tx.setPortions(cooked.id, [second, first]);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listEntries(MONDAY, MONDAY), [cooked], "one day");
      expectData(await tx.listEntries(TUESDAY, TUESDAY), [eater, food], "the next");
      expectData(await tx.listEntriesEating([made.id]), [eater], "eaters");
      expectData(await tx.listDishes([cooked.id]), [made], "dishes");
      expectData(await tx.getDish(made.id), made, "getDish");
      expectData(await tx.listPortions([cooked.id]), [first, second], "portions by person");
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertEntry(cooked)), StorageConflict, "same entry");
    await expectThrows(() => storage.transaction((tx) => tx.updateDish(dish(cooked))), StorageNotFound, "missing dish");
    await storage.transaction((tx) => tx.setPortions(cooked.id, [first]));
    expectData(await storage.transaction((tx) => tx.listPortions([cooked.id])), [first], "replaced");
    await storage.transaction((tx) => tx.deleteEntry(cooked.id));
    await storage.transaction(async (tx) => {
      expectData(await tx.getEntry(cooked.id), null, "deleted");
      expectData(await tx.getDish(made.id), null, "its dish");
      expectData(await tx.listPortions([cooked.id]), [], "its portions");
      await tx.deleteEntry(cooked.id);
    });
  });

  add("a dish is found by its cook, and a meal keeps what it was eaten as", async (storage) => {
    const row = slot("Test Dinner");
    const cooked = entry(row.id);
    const made = dish(cooked);
    const eaten: EntryRecord = { ...entry(row.id, TUESDAY), kind: "food", food_id: newId(FoodId) };
    const cook = newId(CookId);
    await storage.transaction(async (tx) => {
      await tx.insertSlot(row);
      await tx.insertEntry(cooked);
      await tx.insertDish(made);
      await tx.insertEntry(eaten);
      expectData(await tx.getDishByCook(cook), null, "not cooked yet");
      await tx.updateDish({ ...made, cook_id: cook });
      await tx.updateEntry({ ...eaten, done_at: T2, eaten_id: cook });
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.getDishByCook(cook), { ...made, cook_id: cook }, "by its cook");
      expectData(await tx.getEntry(eaten.id), { ...eaten, done_at: T2, eaten_id: cook }, "eaten");
    });
  });

  add("shares are replaced per person; skips are read by date and deleted", async (storage) => {
    const row = slot("Test Dinner");
    const [first, second] = [newId(PersonId), newId(PersonId)].sort();
    const [one, two] = [first ?? newId(PersonId), second ?? newId(PersonId)];
    const share = (person_id: PersonId, percent: number) => ({ person_id, slot_id: row.id, percent, ...stamps });
    const skip = (person_id: PersonId, date = MONDAY) => ({ date, slot_id: row.id, person_id, ...stamps });
    await storage.transaction(async (tx) => {
      await tx.insertSlot(row);
      await tx.setSlotShares(two, [share(two, 100)]);
      await tx.setSlotShares(one, [share(one, 40)]);
      await tx.setSlotShares(one, [share(one, 100)]);
      await tx.insertSkip(skip(one, TUESDAY));
      await tx.insertSkip(skip(two));
      await tx.insertSkip(skip(one));
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertSkip(skip(one))), StorageConflict, "same skip");
    await storage.transaction(async (tx) => {
      expectData(await tx.listSlotShares(), [share(one, 100), share(two, 100)], "shares by person");
      expectData(await tx.listSkips(MONDAY, MONDAY), [skip(one), skip(two)], "one day");
      expectData(await tx.listSkips(MONDAY, TUESDAY), [skip(one), skip(two), skip(one, TUESDAY)], "two days");
      await tx.setSlotShares(one, []);
      await tx.deleteSkip(MONDAY, row.id, one);
      await tx.deleteSkip(MONDAY, row.id, one);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listSlotShares(), [share(two, 100)], "cleared");
      expectData(await tx.listSkips(MONDAY, TUESDAY), [skip(two), skip(one, TUESDAY)], "deleted");
    });
  });

  add("a failed transaction leaves nothing behind", async (storage) => {
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertSlot(slot("Test Lunch"));
          await tx.insertEvent(eventOf(T1));
          throw new StorageNotFound("on purpose");
        }),
      StorageNotFound,
      "the error is passed on",
    );
    await storage.transaction(async (tx) => {
      expectData(await tx.listSlots(), [], "no slot");
      expectData(await tx.listEvents(null, 10), [], "no event");
    });
  });

  add("events are read after one, oldest first, and old ones deleted", async (storage) => {
    const [old, newer] = [eventOf(T1), eventOf(T2)];
    await storage.transaction(async (tx) => {
      await tx.insertEvent(old);
      await tx.insertEvent(newer);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listEvents(null, 1), [old], "limit");
      expectData(await tx.listEvents(old.id, 10), [newer], "after");
      check((await tx.deleteEventsBefore(T2)) === 1, "one deleted");
      expectData(await tx.listEvents(null, 10), [newer], "what is left");
    });
  });

  return tests;
}
