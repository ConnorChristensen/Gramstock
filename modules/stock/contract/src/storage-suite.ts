// The storage test suite every stock adapter must pass (ERD section 2). It is a list of named tests that
// need no test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { gram } from "@gramstock/shared/amounts/gram";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, FoodId, HouseholdId, MovementId, newId, PackageId, PersonId } from "@gramstock/shared/ids";
import type {
  FoodShelfLifeRecord,
  HouseholdSettingsRecord,
  MovementRecord,
  PackageRecord,
  UntrackedFoodRecord,
} from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { StockStorage } from "./storage.ts";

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

/** Plain data (rows, arrays of rows) compared by content. */
function sameData(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function expectData(actual: unknown, expected: unknown, what: string): void {
  check(sameData(actual, expected), `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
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

const HOME = newId(HouseholdId);
const OTHER = newId(HouseholdId);

function packageOf(household: HouseholdId, product: FoodId = newId(FoodId), removed = false, id: PackageId = newId(PackageId)): PackageRecord {
  return {
    id,
    household_id: household,
    product_id: product,
    size: gram.of(500),
    remaining: gram.of(500),
    opened_at: null,
    frozen: false,
    frozen_at: null,
    thawed_at: null,
    date: LocalDate.parse("2026-03-01"),
    date_origin: "printed",
    added_via: "manual",
    removed_at: removed ? T2 : null,
    removed_as: removed ? "used_up" : null,
    created_at: T1,
    updated_at: T1,
  };
}

function movementOf(household: HouseholdId, packageId: PackageId): MovementRecord {
  return {
    id: newId(MovementId),
    household_id: household,
    package_id: packageId,
    kind: "add",
    reverses_id: null,
    amount: gram.of(500),
    person_id: newId(PersonId),
    occurred_at: T1,
    previous_date: null,
    created_at: T1,
    updated_at: T1,
  };
}

function shelfLifeOf(household: HouseholdId, food: FoodId = newId(FoodId)): FoodShelfLifeRecord {
  return {
    household_id: household,
    food_id: food,
    date_type: "best_before",
    sealed_days: 30,
    opened_days: 5,
    frozen_days: null,
    thawed_days: 2,
    usually_frozen: false,
    created_at: T1,
    updated_at: T1,
  };
}

function eventOf(household: HouseholdId | null, at: Timestamp, type = "stock.package.changed"): EventRecord {
  return { id: newId(EventId), household_id: household, type, subject: newId(PackageId), data: { product_id: newId(FoodId) }, occurred_at: at };
}

function untrackedOf(household: HouseholdId, food: FoodId = newId(FoodId)): UntrackedFoodRecord {
  return { household_id: household, food_id: food, created_at: T1, updated_at: T1 };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => StockStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: StockStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("a package is read back as written; a missing one reads as null", async (storage) => {
    const row = packageOf(HOME);
    await storage.transaction((tx) => tx.insertPackage(row));
    expectData(await storage.transaction((tx) => tx.getPackage(HOME, row.id)), row, "getPackage");
    check((await storage.transaction((tx) => tx.getPackage(HOME, newId(PackageId)))) === null, "getPackage of a missing package");
  });

  add("inserting a package with an existing ID conflicts", async (storage) => {
    const row = packageOf(HOME);
    await storage.transaction((tx) => tx.insertPackage(row));
    await expectThrows(() => storage.transaction((tx) => tx.insertPackage(row)), StorageConflict, "second insert");
  });

  add("updating a package replaces it; updating a missing one is not found", async (storage) => {
    const row = packageOf(HOME);
    await storage.transaction((tx) => tx.insertPackage(row));
    const opened = { ...row, opened_at: T2, remaining: gram.of(120), date: null, updated_at: T2 };
    await storage.transaction((tx) => tx.updatePackage(opened));
    expectData(await storage.transaction((tx) => tx.getPackage(HOME, row.id)), opened, "after update");
    await expectThrows(() => storage.transaction((tx) => tx.updatePackage(packageOf(HOME))), StorageNotFound, "update of a missing package");
  });

  add("households can't see each other's packages, even with the same ID", async (storage) => {
    const mine = packageOf(HOME);
    const theirs = { ...packageOf(OTHER), id: mine.id };
    await storage.transaction(async (tx) => {
      await tx.insertPackage(mine);
      await tx.insertPackage(theirs);
    });
    expectData(await storage.transaction((tx) => tx.getPackage(HOME, mine.id)), mine, "my package");
    expectData(await storage.transaction((tx) => tx.getPackage(OTHER, mine.id)), theirs, "their package");
    expectData(await storage.transaction((tx) => tx.listPackages(HOME, { productIds: null, liveOnly: false })), [mine], "my list");
  });

  add("packages are listed by ID, filtered by product and by whether they are removed", async (storage) => {
    const milk = newId(FoodId);
    const rice = newId(FoodId);
    const first = packageOf(HOME, milk);
    const second = packageOf(HOME, rice);
    const third = packageOf(HOME, milk, true);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(third); // inserted out of order on purpose
      await tx.insertPackage(first);
      await tx.insertPackage(second);
    });
    const list = (productIds: FoodId[] | null, liveOnly: boolean) => storage.transaction((tx) => tx.listPackages(HOME, { productIds, liveOnly }));
    const byId = (rows: PackageRecord[]) => rows.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    expectData(await list(null, false), byId([first, second, third]), "every package, by ID");
    expectData(await list(null, true), byId([first, second]), "live packages");
    expectData(await list([milk], false), byId([first, third]), "milk, removed included");
    expectData(await list([milk], true), [first], "live milk");
    expectData(await list([milk, rice], true), byId([first, second]), "live milk and rice");
    expectData(await list([], false), [], "no products");
  });

  add("a movement is read back as written; a missing one reads as null", async (storage) => {
    const pack = packageOf(HOME);
    const row = movementOf(HOME, pack.id);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(pack);
      await tx.insertMovement(row);
    });
    expectData(await storage.transaction((tx) => tx.getMovement(HOME, row.id)), row, "getMovement");
    check((await storage.transaction((tx) => tx.getMovement(OTHER, row.id))) === null, "another household's movement");
    check((await storage.transaction((tx) => tx.getMovement(HOME, newId(MovementId)))) === null, "getMovement of a missing movement");
  });

  add("inserting a movement with an existing ID conflicts", async (storage) => {
    const pack = packageOf(HOME);
    const row = movementOf(HOME, pack.id);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(pack);
      await tx.insertMovement(row);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertMovement(row)), StorageConflict, "second insert");
  });

  add("a package's movements are listed oldest first and only its own", async (storage) => {
    const target = newId(PackageId);
    const other = packageOf(HOME);
    const first = movementOf(HOME, target);
    const second = { ...movementOf(HOME, target), kind: "open" as const, previous_date: LocalDate.parse("2026-03-01") };
    const elsewhere = movementOf(HOME, other.id);
    const foreign = movementOf(OTHER, target);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(packageOf(HOME, undefined, false, target));
      await tx.insertPackage(packageOf(OTHER, undefined, false, target));
      await tx.insertPackage(other);
      await tx.insertMovement(second); // inserted out of order on purpose
      await tx.insertMovement(first);
      await tx.insertMovement(elsewhere);
      await tx.insertMovement(foreign);
    });
    expectData(await storage.transaction((tx) => tx.listMovements(HOME, target)), [first, second].toSorted((a, b) => (a.id < b.id ? -1 : 1)), "movements");
  });

  add("shelf-life settings are put, replaced, listed for chosen foods and deleted", async (storage) => {
    const milk = shelfLifeOf(HOME);
    const rice = shelfLifeOf(HOME);
    const theirs = { ...shelfLifeOf(OTHER), food_id: milk.food_id };
    await storage.transaction(async (tx) => {
      await tx.putFoodShelfLife(milk);
      await tx.putFoodShelfLife(rice);
      await tx.putFoodShelfLife(theirs);
    });
    expectData(await storage.transaction((tx) => tx.getFoodShelfLife(HOME, milk.food_id)), milk, "getFoodShelfLife");
    const changed = { ...milk, sealed_days: 10, date_type: null, updated_at: T2 };
    await storage.transaction((tx) => tx.putFoodShelfLife(changed));
    expectData(await storage.transaction((tx) => tx.getFoodShelfLife(HOME, milk.food_id)), changed, "after replacing");
    const listed = await storage.transaction((tx) => tx.listFoodShelfLives(HOME, [milk.food_id, rice.food_id, newId(FoodId)]));
    expectData(listed.toSorted((a, b) => (a.food_id < b.food_id ? -1 : 1)), [changed, rice].toSorted((a, b) => (a.food_id < b.food_id ? -1 : 1)), "listed for three foods, one with none");
    expectData(await storage.transaction((tx) => tx.getFoodShelfLife(OTHER, milk.food_id)), theirs, "another household's row");
    check(await storage.transaction((tx) => tx.deleteFoodShelfLife(HOME, milk.food_id)), "delete of an existing row");
    check(!(await storage.transaction((tx) => tx.deleteFoodShelfLife(HOME, milk.food_id))), "delete of a missing row");
    check((await storage.transaction((tx) => tx.getFoodShelfLife(HOME, milk.food_id))) === null, "row after delete");
    expectData(await storage.transaction((tx) => tx.getFoodShelfLife(OTHER, milk.food_id)), theirs, "another household's row after delete");
  });

  add("household settings are put and replaced, one row per household", async (storage) => {
    check((await storage.transaction((tx) => tx.getHouseholdSettings(HOME))) === null, "settings before any put");
    const row: HouseholdSettingsRecord = { household_id: HOME, caution: "typical", reminder_time: null, created_at: T1, updated_at: T1 };
    await storage.transaction((tx) => tx.putHouseholdSettings(row));
    expectData(await storage.transaction((tx) => tx.getHouseholdSettings(HOME)), row, "settings after put");
    const changed: HouseholdSettingsRecord = { ...row, caution: "cautious", reminder_time: "08:00", updated_at: T2 };
    await storage.transaction((tx) => tx.putHouseholdSettings(changed));
    expectData(await storage.transaction((tx) => tx.getHouseholdSettings(HOME)), changed, "settings after replacing");
    check((await storage.transaction((tx) => tx.getHouseholdSettings(OTHER))) === null, "another household's settings");
  });

  add("a not-stocked food is inserted once, read back, deleted, and kept apart per household", async (storage) => {
    const row = untrackedOf(HOME);
    await storage.transaction((tx) => tx.insertUntrackedFood(row));
    expectData(await storage.transaction((tx) => tx.getUntrackedFood(HOME, row.food_id)), row, "getUntrackedFood");
    check((await storage.transaction((tx) => tx.getUntrackedFood(OTHER, row.food_id))) === null, "another household's row");
    await expectThrows(() => storage.transaction((tx) => tx.insertUntrackedFood(row)), StorageConflict, "second insert");
    check(await storage.transaction((tx) => tx.deleteUntrackedFood(HOME, row.food_id)), "delete of an existing row");
    check(!(await storage.transaction((tx) => tx.deleteUntrackedFood(HOME, row.food_id))), "delete of a missing row");
    check((await storage.transaction((tx) => tx.getUntrackedFood(HOME, row.food_id))) === null, "row after delete");
  });

  add("a transaction that throws keeps nothing it wrote", async (storage) => {
    const kept = packageOf(HOME);
    const lost = packageOf(HOME);
    await storage.transaction((tx) => tx.insertPackage(kept));
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertPackage(lost);
          await tx.insertMovement(movementOf(HOME, lost.id));
          await tx.updatePackage({ ...kept, remaining: gram.of(1), updated_at: T2 });
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    check((await storage.transaction((tx) => tx.getPackage(HOME, lost.id))) === null, "package written in the failed transaction");
    expectData(await storage.transaction((tx) => tx.listMovements(HOME, lost.id)), [], "movements written in the failed transaction");
    expectData(await storage.transaction((tx) => tx.getPackage(HOME, kept.id)), kept, "package updated in the failed transaction");
  });

  add("a transaction sees its own writes", async (storage) => {
    const row = packageOf(HOME);
    const seen = await storage.transaction(async (tx) => {
      await tx.insertPackage(row);
      return tx.getPackage(HOME, row.id);
    });
    expectData(seen, row, "package read inside the transaction that wrote it");
  });

  add("events are saved, listed oldest first, after an ID and up to a limit", async (storage) => {
    const events = [eventOf(HOME, T1), eventOf(HOME, T1), eventOf(HOME, T2)];
    await storage.transaction(async (tx) => {
      for (const event of events) {
        await tx.insertEvent(event);
      }
    });
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), events, "all events");
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, events[0]?.id ?? null, 10)), events.slice(1), "events after the first");
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 2)), events.slice(0, 2), "a page of two");
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, events[2]?.id ?? null, 10)), [], "events after the last");
  });

  add("households can't see each other's events", async (storage) => {
    const mine = eventOf(HOME, T1);
    await storage.transaction(async (tx) => {
      await tx.insertEvent(mine);
      await tx.insertEvent(eventOf(OTHER, T1));
      await tx.insertEvent(eventOf(null, T1));
    });
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [mine], "events of one household");
  });

  add("an event ID can be saved once", async (storage) => {
    const event = eventOf(HOME, T1);
    await storage.transaction((tx) => tx.insertEvent(event));
    await expectThrows(() => storage.transaction((tx) => tx.insertEvent(event)), StorageConflict, "second insert");
  });

  add("an event is kept or lost with the change it was saved with", async (storage) => {
    const row = packageOf(HOME);
    const kept = eventOf(HOME, T1);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(row);
      await tx.insertEvent(kept);
    });
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertEvent(eventOf(HOME, T2));
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [kept], "events after a failed transaction");
  });

  add("old events of every household are deleted and counted", async (storage) => {
    const recent = eventOf(HOME, T2);
    await storage.transaction(async (tx) => {
      for (const event of [eventOf(HOME, T1), eventOf(OTHER, T1), eventOf(null, T1), recent]) {
        await tx.insertEvent(event);
      }
    });
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 3, "number deleted");
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [recent], "events left");
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 0, "deleting again");
  });

  return tests;
}
