// The storage test suite every nutrition adapter must pass (ERD section 2). It is a list of named tests that need no
// test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, FoodId, newId, PersonId, TargetId } from "@gramstock/shared/ids";
import { Per100, PerDay } from "./nutrients.ts";
import type { FoodRecord, FoodValueRecord, PersonSettingsRecord, TargetRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { NutritionStorage } from "./storage.ts";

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
const stamps = { created_at: T1, updated_at: T1 };

function food(): FoodRecord {
  return { food_id: newId(FoodId), ...stamps };
}

function value(of: FoodRecord, nutrient_code: FoodValueRecord["nutrient_code"], per_100: number): FoodValueRecord {
  return { food_id: of.food_id, nutrient_code, per_100: Per100.parse(per_100), source: "label", is_estimate: false, ...stamps };
}

function person(): PersonSettingsRecord {
  return { person_id: newId(PersonId), tracking: true, tracking_since: LocalDate.parse("2026-01-01"), energy_unit: null, on_target_percent: 10, close_percent: 20, ...stamps };
}

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "nutrition.settings.changed", subject: newId(PersonId), data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => NutritionStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: NutritionStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("a food's row is inserted once and updated only if there", async (storage) => {
    const row = food();
    await storage.transaction(async (tx) => {
      expectData(await tx.getFood(row.food_id), null, "none yet");
      await tx.insertFood(row);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertFood(row)), StorageConflict, "twice");
    await expectThrows(() => storage.transaction((tx) => tx.updateFood(food())), StorageNotFound, "a missing one");
    await storage.transaction((tx) => tx.updateFood({ ...row, updated_at: T2 }));
    await storage.transaction(async (tx) => {
      expectData(await tx.getFood(row.food_id), { ...row, updated_at: T2 }, "updated");
    });
  });

  add("a food's values are replaced as a whole, and listed by nutrient", async (storage) => {
    const [mine, other] = [food(), food()];
    await storage.transaction(async (tx) => {
      await tx.insertFood(mine);
      await tx.insertFood(other);
      await tx.setValues(mine.food_id, [value(mine, "protein", 5000), value(mine, "energy_kcal", 0)]);
      await tx.setValues(other.food_id, [value(other, "fat", 1)]);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listValues(mine.food_id), [value(mine, "energy_kcal", 0), value(mine, "protein", 5000)], "both, 0 kept");
      await tx.setValues(mine.food_id, [value(mine, "salt", 250)]);
      expectData(await tx.listValues(mine.food_id), [value(mine, "salt", 250)], "replaced");
      await tx.setValues(mine.food_id, []);
      expectData(await tx.listValues(mine.food_id), [], "cleared");
      expectData(await tx.listValues(other.food_id), [value(other, "fat", 1)], "the other's stay");
    });
  });

  add("a person's settings are put, then replaced", async (storage) => {
    const row = person();
    await storage.transaction(async (tx) => {
      expectData(await tx.getPersonSettings(row.person_id), null, "none yet");
      await tx.putPersonSettings(row);
    });
    const off: PersonSettingsRecord = { ...row, tracking: false, tracking_since: null, energy_unit: "kJ", on_target_percent: 5, close_percent: 30, updated_at: T2 };
    await storage.transaction((tx) => tx.putPersonSettings(off));
    await storage.transaction(async (tx) => {
      expectData(await tx.getPersonSettings(row.person_id), off, "replaced");
      expectData(await tx.listPersonSettings(), [off], "listed");
    });
  });

  add("a target is put by person, nutrient, kind and first day, and listed in that order", async (storage) => {
    const mine = newId(PersonId);
    const target = (nutrient_code: TargetRecord["nutrient_code"], valid_from: string, amount: number | null, person_id = mine): TargetRecord => ({
      id: newId(TargetId),
      person_id,
      nutrient_code,
      kind: "target",
      amount: amount === null ? null : PerDay.parse(amount),
      valid_from: LocalDate.parse(valid_from),
      ...stamps,
    });
    const [later, first, protein] = [target("energy_kcal", "2026-03-01", null), target("energy_kcal", "2026-01-01", 2_000_000), target("protein", "2026-01-01", 100_000)];
    await storage.transaction(async (tx) => {
      await tx.putTarget(protein);
      await tx.putTarget(later);
      await tx.putTarget(first);
      await tx.putTarget(target("fat", "2026-01-01", 1000, newId(PersonId)));
    });
    const replaced: TargetRecord = { ...first, amount: PerDay.parse(1_800_000), updated_at: T2 };
    await storage.transaction((tx) => tx.putTarget(replaced));
    await storage.transaction(async (tx) => {
      expectData(await tx.listTargets(mine), [replaced, later, protein], "one row per day, only mine");
    });
  });

  add("rows returned are copies", async (storage) => {
    const row = person();
    await storage.transaction((tx) => tx.putPersonSettings(row));
    await storage.transaction(async (tx) => {
      const read = await tx.getPersonSettings(row.person_id);
      if (read !== null) {
        read.tracking = false;
      }
      expectData(await tx.getPersonSettings(row.person_id), row, "unchanged");
    });
  });

  add("a failed transaction leaves nothing behind", async (storage) => {
    const row = food();
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertFood(row);
          await tx.insertEvent(eventOf(T1));
          throw new StorageNotFound("on purpose");
        }),
      StorageNotFound,
      "the error is passed on",
    );
    await storage.transaction(async (tx) => {
      expectData(await tx.getFood(row.food_id), null, "no food");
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
