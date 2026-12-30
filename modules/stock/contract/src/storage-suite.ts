// The storage test suite every stock adapter must pass (ERD section 2). It is a list of named tests that
// need no test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { gram } from "@gramstock/shared/amounts/gram";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { CookId, EventId, FoodId, KeepStockedId, MovementId, PackageId, PersonId, ShelfLifeId, ShortfallId, UnknownScanId, newId } from "@gramstock/shared/ids";
import type {
  FoodShelfLifeRecord,
  HouseholdSettingsRecord,
  KeepStockedRecord,
  MovementRecord,
  PackageRecord,
  ShelfLifeRecord,
  ShortfallRecord,
  UnknownScanRecord,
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

function packageOf(product: FoodId = newId(FoodId), removed = false, id: PackageId = newId(PackageId)): PackageRecord {
  return {
    id,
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
    cook_id: null,
    removed_at: removed ? T2 : null,
    removed_as: removed ? "used_up" : null,
    created_at: T1,
    updated_at: T1,
  };
}

function unknownScanOf(at: Timestamp): UnknownScanRecord {
  return { id: newId(UnknownScanId), barcode: "4001234567890", person_id: newId(PersonId), occurred_at: at, created_at: at, updated_at: at };
}

function movementOf(packageId: PackageId): MovementRecord {
  return {
    id: newId(MovementId),
    package_id: packageId,
    kind: "add",
    reverses_id: null,
    amount: gram.of(500),
    cook_id: null,
    person_id: newId(PersonId),
    occurred_at: T1,
    previous_date: null,
    previous_date_origin: null,
    created_at: T1,
    updated_at: T1,
  };
}

function pickOf(food: FoodId = newId(FoodId)): FoodShelfLifeRecord {
  return { food_id: food, shelf_life_id: null, date_type: "use_by", created_at: T1, updated_at: T1 };
}

function shelfLifeOf(name: string | null, onlyFor: FoodId | null = null): ShelfLifeRecord {
  return {
    id: newId(ShelfLifeId),
    name,
    only_for: onlyFor,
    date_type: "best_before",
    sealed_days: 60,
    opened_days: 5,
    frozen_days: null,
    thawed_days: null,
    sealed_unit: "month",
    opened_unit: "day",
    frozen_unit: null,
    thawed_unit: null,
    usually_frozen: false,
    created_at: T1,
    updated_at: T1,
  };
}

function eventOf(at: Timestamp, type = "stock.package.changed"): EventRecord {
  return { id: newId(EventId), type, subject: newId(PackageId), data: { product_id: newId(FoodId) }, occurred_at: at };
}

function untrackedOf(food: FoodId = newId(FoodId)): UntrackedFoodRecord {
  return { food_id: food, created_at: T1, updated_at: T1 };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => StockStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: StockStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("a package is read back as written; a missing one reads as null", async (storage) => {
    const row = packageOf();
    await storage.transaction((tx) => tx.insertPackage(row));
    expectData(await storage.transaction((tx) => tx.getPackage(row.id)), row, "getPackage");
    check((await storage.transaction((tx) => tx.getPackage(newId(PackageId)))) === null, "getPackage of a missing package");
  });

  add("inserting a package with an existing ID conflicts", async (storage) => {
    const row = packageOf();
    await storage.transaction((tx) => tx.insertPackage(row));
    await expectThrows(() => storage.transaction((tx) => tx.insertPackage(row)), StorageConflict, "second insert");
  });

  add("updating a package replaces it; updating a missing one is not found", async (storage) => {
    const row = packageOf();
    await storage.transaction((tx) => tx.insertPackage(row));
    const opened = { ...row, opened_at: T2, remaining: gram.of(120), date: null, updated_at: T2 };
    await storage.transaction((tx) => tx.updatePackage(opened));
    expectData(await storage.transaction((tx) => tx.getPackage(row.id)), opened, "after update");
    await expectThrows(() => storage.transaction((tx) => tx.updatePackage(packageOf())), StorageNotFound, "update of a missing package");
  });

  add("packages are listed by ID, filtered by product and by whether they are removed", async (storage) => {
    const milk = newId(FoodId);
    const rice = newId(FoodId);
    const first = packageOf(milk);
    const second = packageOf(rice);
    const third = packageOf(milk, true);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(third); // inserted out of order on purpose
      await tx.insertPackage(first);
      await tx.insertPackage(second);
    });
    const list = (productIds: FoodId[] | null, liveOnly: boolean) => storage.transaction((tx) => tx.listPackages({ productIds, liveOnly }));
    const byId = (rows: PackageRecord[]) => rows.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    expectData(await list(null, false), byId([first, second, third]), "every package, by ID");
    expectData(await list(null, true), byId([first, second]), "live packages");
    expectData(await list([milk], false), byId([first, third]), "milk, removed included");
    expectData(await list([milk], true), [first], "live milk");
    expectData(await list([milk, rice], true), byId([first, second]), "live milk and rice");
    expectData(await list([], false), [], "no products");
  });

  add("a movement is read back as written; a missing one reads as null", async (storage) => {
    const pack = packageOf();
    const row = movementOf(pack.id);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(pack);
      await tx.insertMovement(row);
    });
    expectData(await storage.transaction((tx) => tx.getMovement(row.id)), row, "getMovement");
    check((await storage.transaction((tx) => tx.getMovement(newId(MovementId)))) === null, "getMovement of a missing movement");
  });

  add("inserting a movement with an existing ID conflicts", async (storage) => {
    const pack = packageOf();
    const row = movementOf(pack.id);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(pack);
      await tx.insertMovement(row);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertMovement(row)), StorageConflict, "second insert");
  });

  add("a package's movements are listed oldest first and only its own", async (storage) => {
    const target = newId(PackageId);
    const other = packageOf();
    const first = movementOf(target);
    const second = { ...movementOf(target), kind: "open" as const, previous_date: LocalDate.parse("2026-03-01") };
    const elsewhere = movementOf(other.id);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(packageOf(undefined, false, target));
      await tx.insertPackage(other);
      await tx.insertMovement(second); // inserted out of order on purpose
      await tx.insertMovement(first);
      await tx.insertMovement(elsewhere);
    });
    expectData(await storage.transaction((tx) => tx.listMovements(target)), [first, second].toSorted((a, b) => (a.id < b.id ? -1 : 1)), "movements");
  });

  add("a product's pick is put, replaced, listed and deleted", async (storage) => {
    const milk = pickOf();
    const rice = pickOf();
    check((await storage.transaction((tx) => tx.getFoodShelfLife(milk.food_id))) === null, "a pick before any put");
    await storage.transaction(async (tx) => {
      await tx.putFoodShelfLife(milk);
      await tx.putFoodShelfLife(rice);
    });
    expectData(await storage.transaction((tx) => tx.getFoodShelfLife(milk.food_id)), milk, "getFoodShelfLife");
    const cans = shelfLifeOf("Test Cans");
    const changed = { ...milk, shelf_life_id: cans.id, date_type: null, updated_at: T2 };
    await storage.transaction(async (tx) => {
      await tx.putShelfLife(cans);
      await tx.putFoodShelfLife(changed);
    });
    expectData(await storage.transaction((tx) => tx.listFoodShelfLives()), [changed, rice].toSorted((a, b) => (a.food_id < b.food_id ? -1 : 1)), "listFoodShelfLives");
    check(await storage.transaction((tx) => tx.deleteFoodShelfLife(milk.food_id)), "delete of an existing row");
    check(!(await storage.transaction((tx) => tx.deleteFoodShelfLife(milk.food_id))), "delete of a missing row");
    check((await storage.transaction((tx) => tx.getFoodShelfLife(milk.food_id))) === null, "row after delete");
  });

  add("shelf lives are put, replaced, listed and deleted, named ones and a product's own", async (storage) => {
    const cans = shelfLifeOf("Test Canned goods");
    const own = shelfLifeOf(null, newId(FoodId));
    await storage.transaction(async (tx) => {
      await tx.putShelfLife(cans);
      await tx.putShelfLife(own);
    });
    const changed = { ...cans, name: "Test Cans", sealed_days: 365, sealed_unit: "year" as const, usually_frozen: true, updated_at: T2 };
    await storage.transaction((tx) => tx.putShelfLife(changed));
    expectData(await storage.transaction((tx) => tx.getShelfLife(cans.id)), changed, "getShelfLife");
    expectData(await storage.transaction((tx) => tx.listShelfLives()), [changed, own].toSorted((a, b) => (a.id < b.id ? -1 : 1)), "listShelfLives");
    check(await storage.transaction((tx) => tx.deleteShelfLife(own.id)), "delete of an existing row");
    check(!(await storage.transaction((tx) => tx.deleteShelfLife(own.id))), "delete of a missing row");
    check((await storage.transaction((tx) => tx.getShelfLife(own.id))) === null, "row after delete");
  });

  add("household settings are put and replaced, as one row", async (storage) => {
    check((await storage.transaction((tx) => tx.getHouseholdSettings())) === null, "settings before any put");
    const row: HouseholdSettingsRecord = { reminder_time: null, printed_date_order: "dmy", expiring_soon_days: 7, leftovers_shelf_life_id: null, created_at: T1, updated_at: T1 };
    await storage.transaction((tx) => tx.putHouseholdSettings(row));
    expectData(await storage.transaction((tx) => tx.getHouseholdSettings()), row, "settings after put");
    const changed: HouseholdSettingsRecord = { ...row, reminder_time: "08:00", printed_date_order: "mdy", expiring_soon_days: 0, leftovers_shelf_life_id: newId(ShelfLifeId), updated_at: T2 };
    await storage.transaction((tx) => tx.putHouseholdSettings(changed));
    expectData(await storage.transaction((tx) => tx.getHouseholdSettings()), changed, "settings after replacing");
  });

  add("a not-stocked food is inserted once, read back and deleted", async (storage) => {
    const row = untrackedOf();
    await storage.transaction((tx) => tx.insertUntrackedFood(row));
    expectData(await storage.transaction((tx) => tx.getUntrackedFood(row.food_id)), row, "getUntrackedFood");
    await expectThrows(() => storage.transaction((tx) => tx.insertUntrackedFood(row)), StorageConflict, "second insert");
    check(await storage.transaction((tx) => tx.deleteUntrackedFood(row.food_id)), "delete of an existing row");
    check(!(await storage.transaction((tx) => tx.deleteUntrackedFood(row.food_id))), "delete of a missing row");
    check((await storage.transaction((tx) => tx.getUntrackedFood(row.food_id))) === null, "row after delete");
  });

  add("a minimum is one to a food, read, replaced, listed by ID and deleted", async (storage) => {
    const minimum = (): KeepStockedRecord => ({ id: newId(KeepStockedId), food_id: newId(FoodId), min_amount: gram.of(200), created_at: T1, updated_at: T1 });
    const [first, second] = [minimum(), minimum()];
    await storage.transaction(async (tx) => {
      await tx.insertKeepStocked(second);
      await tx.insertKeepStocked(first);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertKeepStocked({ ...minimum(), food_id: first.food_id })), StorageConflict, "a second for a food");
    const changed = { ...first, min_amount: gram.of(0.001), updated_at: T2 };
    await storage.transaction((tx) => tx.updateKeepStocked(changed));
    await expectThrows(() => storage.transaction((tx) => tx.updateKeepStocked(minimum())), StorageNotFound, "missing");
    expectData(await storage.transaction((tx) => tx.getKeepStocked(first.food_id)), changed, "getKeepStocked");
    expectData(await storage.transaction((tx) => tx.listKeepStocked()), [changed, second], "listKeepStocked");
    check(await storage.transaction((tx) => tx.deleteKeepStocked(first.food_id)), "delete of an existing row");
    check(!(await storage.transaction((tx) => tx.deleteKeepStocked(first.food_id))), "delete of a missing row");
    check((await storage.transaction((tx) => tx.getKeepStocked(first.food_id))) === null, "row after delete");
  });

  add("a transaction that throws keeps nothing it wrote", async (storage) => {
    const kept = packageOf();
    const lost = packageOf();
    await storage.transaction((tx) => tx.insertPackage(kept));
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertPackage(lost);
          await tx.insertMovement(movementOf(lost.id));
          await tx.updatePackage({ ...kept, remaining: gram.of(1), updated_at: T2 });
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    check((await storage.transaction((tx) => tx.getPackage(lost.id))) === null, "package written in the failed transaction");
    expectData(await storage.transaction((tx) => tx.listMovements(lost.id)), [], "movements written in the failed transaction");
    expectData(await storage.transaction((tx) => tx.getPackage(kept.id)), kept, "package updated in the failed transaction");
  });

  add("a transaction sees its own writes", async (storage) => {
    const row = packageOf();
    const seen = await storage.transaction(async (tx) => {
      await tx.insertPackage(row);
      return tx.getPackage(row.id);
    });
    expectData(seen, row, "package read inside the transaction that wrote it");
  });

  add("events are saved, listed oldest first, after an ID and up to a limit", async (storage) => {
    const events = [eventOf(T1), eventOf(T1), eventOf(T2)];
    await storage.transaction(async (tx) => {
      for (const event of events) {
        await tx.insertEvent(event);
      }
    });
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), events, "all events");
    expectData(await storage.transaction((tx) => tx.listEvents(events[0]?.id ?? null, 10)), events.slice(1), "events after the first");
    expectData(await storage.transaction((tx) => tx.listEvents(null, 2)), events.slice(0, 2), "a page of two");
    expectData(await storage.transaction((tx) => tx.listEvents(events[2]?.id ?? null, 10)), [], "events after the last");
  });

  add("the last event handled is kept for each module, and not by a failed transaction", async (storage) => {
    const [first, second] = [newId(EventId), newId(EventId)];
    check((await storage.transaction((tx) => tx.getLastHandled("catalog"))) === null, "nothing handled yet");
    await storage.transaction((tx) => tx.putLastHandled("catalog", first));
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.putLastHandled("catalog", second);
          throw new SuiteFailure("the transaction");
        }),
      SuiteFailure,
      "the transaction",
    );
    check((await storage.transaction((tx) => tx.getLastHandled("catalog"))) === first, "the one kept");
    await storage.transaction((tx) => tx.putLastHandled("catalog", second));
    check((await storage.transaction((tx) => tx.getLastHandled("catalog"))) === second, "replaced");
    check((await storage.transaction((tx) => tx.getLastHandled("recipes"))) === null, "another module's");
  });

  add("an event ID can be saved once", async (storage) => {
    const event = eventOf(T1);
    await storage.transaction((tx) => tx.insertEvent(event));
    await expectThrows(() => storage.transaction((tx) => tx.insertEvent(event)), StorageConflict, "second insert");
  });

  add("an event is kept or lost with the change it was saved with", async (storage) => {
    const row = packageOf();
    const kept = eventOf(T1);
    await storage.transaction(async (tx) => {
      await tx.insertPackage(row);
      await tx.insertEvent(kept);
    });
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertEvent(eventOf(T2));
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), [kept], "events after a failed transaction");
  });

  add("old events are deleted and counted", async (storage) => {
    const recent = eventOf(T2);
    await storage.transaction(async (tx) => {
      for (const event of [eventOf(T1), eventOf(T1), eventOf(T1), recent]) {
        await tx.insertEvent(event);
      }
    });
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 3, "number deleted");
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), [recent], "events left");
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 0, "deleting again");
  });

  add("adds since a moment are listed, and no other movements", async (storage) => {
    const row = packageOf();
    const early = movementOf(row.id);
    const late = { ...movementOf(row.id), occurred_at: T2 };
    const other = { ...movementOf(row.id), kind: "open" as const, occurred_at: T2 };
    await storage.transaction(async (tx) => {
      await tx.insertPackage(row);
      for (const movement of [early, late, other]) {
        await tx.insertMovement(movement);
      }
    });
    expectData(await storage.transaction((tx) => tx.listAddsSince(T2)), [late], "adds since the later moment");
    expectData(await storage.transaction((tx) => tx.listAddsSince(T1)), [early, late], "adds since the earlier moment");
  });

  add("unknown scans are saved once, listed since a moment and deleted before one", async (storage) => {
    const early = unknownScanOf(T1);
    const late = unknownScanOf(T2);
    await storage.transaction(async (tx) => {
      await tx.insertUnknownScan(early);
      await tx.insertUnknownScan(late);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertUnknownScan(early)), StorageConflict, "second insert");
    expectData(await storage.transaction((tx) => tx.getUnknownScan(early.id)), early, "read back");
    expectData(await storage.transaction((tx) => tx.listUnknownScansSince(T1)), [early, late], "both");
    expectData(await storage.transaction((tx) => tx.listUnknownScansSince(T2)), [late], "the later one");
    await storage.transaction((tx) => tx.deleteUnknownScansBefore(T2));
    expectData(await storage.transaction((tx) => tx.listUnknownScansSince(T1)), [late], "after deleting");
  });

  add("a cook's leftovers and movements are listed by its ID", async (storage) => {
    const cook = newId(CookId);
    const leftovers: PackageRecord = { ...packageOf(), added_via: "cook", cook_id: cook };
    const other = packageOf();
    const drawn: MovementRecord = { ...movementOf(other.id), kind: "open", cook_id: cook, previous_date: LocalDate.parse("2026-03-01"), previous_date_origin: "printed" };
    await storage.transaction(async (tx) => {
      await tx.insertPackage(leftovers);
      await tx.insertPackage(other);
      await tx.insertMovement(drawn);
      await tx.insertMovement(movementOf(other.id));
    });
    expectData(await storage.transaction((tx) => tx.listCookPackages(cook)), [leftovers], "the cook's packages");
    expectData(await storage.transaction((tx) => tx.listCookMovements(cook)), [drawn], "the cook's movements");
    expectData(await storage.transaction((tx) => tx.listCookMovements(newId(CookId))), [], "another cook's movements");
  });

  add("shortfalls are listed by cook, food and whether they are resolved", async (storage) => {
    const cook = newId(CookId);
    const shortfall = (cookId: CookId | null): ShortfallRecord => ({ id: newId(ShortfallId), food_id: newId(FoodId), amount: gram.of(20), cook_id: cookId, occurred_at: T1, resolved_at: null, created_at: T1, updated_at: T1 });
    const first = shortfall(cook);
    const second = shortfall(null);
    await storage.transaction(async (tx) => {
      await tx.insertShortfall(first);
      await tx.insertShortfall(second);
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertShortfall(first)), StorageConflict, "second insert");
    const list = (cookId: CookId | null, foodIds: FoodId[] | null, unresolvedOnly: boolean) => storage.transaction((tx) => tx.listShortfalls({ cookId, foodIds, unresolvedOnly }));
    expectData(await list(null, null, true), [first, second], "all unresolved");
    expectData(await list(cook, null, true), [first], "of the cook");
    expectData(await list(null, [second.food_id], true), [second], "of a food");
    expectData(await list(null, [], true), [], "of no foods");
    const resolved = { ...first, resolved_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updateShortfall(resolved));
    expectData(await list(null, null, true), [second], "unresolved after resolving one");
    expectData(await list(cook, null, false), [resolved], "resolved ones too");
    await expectThrows(() => storage.transaction((tx) => tx.updateShortfall(shortfall(cook))), StorageNotFound, "update of a missing shortfall");
  });

  return tests;
}
