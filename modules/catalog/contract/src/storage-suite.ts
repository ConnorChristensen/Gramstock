// The storage test suite every catalog adapter must pass (ERD section 2). It is a list of named tests
// that need no test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { gram } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, FoodId, HouseholdId, newId } from "@gramstock/shared/ids";
import { Barcode, FoodName, PackagesPerScan, ProductBrand, SettingKey } from "./records.ts";
import type {
  BarcodeRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  ProductRecord,
} from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { CatalogStorage } from "./storage.ts";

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

function food(household: HouseholdId, kind: "product" | "category", name: string): FoodRecord {
  return {
    id: newId(FoodId),
    household_id: household,
    kind,
    name: FoodName.parse(name),
    measure: "g",
    archived_at: null,
    created_at: T1,
    updated_at: T1,
  };
}

function productOf(row: FoodRecord): ProductRecord {
  return {
    food_id: row.id,
    household_id: row.household_id,
    brand: ProductBrand.parse("Test Brand"),
    package_size: gram.of(500),
    loose: false,
    created_at: T1,
    updated_at: T1,
  };
}

function edge(household: HouseholdId, category: FoodRecord, member: FoodRecord): MembershipRecord {
  return { household_id: household, category_id: category.id, member_id: member.id, created_at: T1, updated_at: T1 };
}

function barcodeOf(household: HouseholdId, code: string, product: FoodRecord, perScan = 1): BarcodeRecord {
  return {
    household_id: household,
    barcode: Barcode.parse(code),
    product_id: product.id,
    packages_per_scan: PackagesPerScan.parse(perScan),
    created_at: T1,
    updated_at: T1,
  };
}

function eventOf(household: HouseholdId | null, subject: FoodId, at: Timestamp, type = "catalog.food.created"): EventRecord {
  return { id: newId(EventId), household_id: household, type, subject, data: {}, occurred_at: at };
}

function choiceOf(household: HouseholdId, foodRow: FoodRecord, category: FoodRecord, key = "stock.shelf_life"): InheritanceChoiceRecord {
  return {
    household_id: household,
    food_id: foodRow.id,
    setting_key: SettingKey.parse(key),
    winning_category_id: category.id,
    created_at: T1,
    updated_at: T1,
  };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => CatalogStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: CatalogStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("a food is read back as written", async (storage) => {
    const row = food(HOME, "category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    expectData(await storage.transaction((tx) => tx.getFood(HOME, row.id)), row, "getFood");
    expectData(await storage.transaction((tx) => tx.listFoods(HOME)), [row], "listFoods");
  });

  add("a missing food reads as null", async (storage) => {
    check((await storage.transaction((tx) => tx.getFood(HOME, newId(FoodId)))) === null, "getFood of a missing food");
  });

  add("inserting a food with an existing ID conflicts", async (storage) => {
    const row = food(HOME, "category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    await expectThrows(() => storage.transaction((tx) => tx.insertFood(row)), StorageConflict, "second insert");
  });

  add("updating a food replaces it; updating a missing one is not found", async (storage) => {
    const row = food(HOME, "category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    const renamed = { ...row, name: FoodName.parse("Test Noodles"), updated_at: T2 };
    await storage.transaction((tx) => tx.updateFood(renamed));
    expectData(await storage.transaction((tx) => tx.getFood(HOME, row.id)), renamed, "after update");
    await expectThrows(() => storage.transaction((tx) => tx.updateFood(food(HOME, "category", "Missing"))), StorageNotFound, "update of a missing food");
  });

  add("households can't see each other's foods", async (storage) => {
    const mine = food(HOME, "category", "Test Mine");
    const theirs = food(OTHER, "category", "Test Theirs");
    await storage.transaction(async (tx) => {
      await tx.insertFood(mine);
      await tx.insertFood(theirs);
    });
    check((await storage.transaction((tx) => tx.getFood(HOME, theirs.id))) === null, "other household's food by ID");
    expectData(await storage.transaction((tx) => tx.listFoods(HOME)), [mine], "listFoods of one household");
  });

  add("rows returned are copies", async (storage) => {
    const row = food(HOME, "category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    const read = await storage.transaction((tx) => tx.getFood(HOME, row.id));
    check(read !== null, "food exists");
    if (read !== null) {
      read.updated_at = T2;
    }
    expectData(await storage.transaction((tx) => tx.getFood(HOME, row.id)), row, "stored food after changing a copy");
  });

  add("a product is read back, and updated", async (storage) => {
    const row = food(HOME, "product", "Test Rice 500 g");
    const extra = productOf(row);
    await storage.transaction(async (tx) => {
      await tx.insertFood(row);
      await tx.insertProduct(extra);
    });
    expectData(await storage.transaction((tx) => tx.getProduct(HOME, row.id)), extra, "getProduct");
    const changed = { ...extra, brand: null, updated_at: T2 };
    await storage.transaction((tx) => tx.updateProduct(changed));
    expectData(await storage.transaction((tx) => tx.getProduct(HOME, row.id)), changed, "after update");
    await expectThrows(() => storage.transaction((tx) => tx.insertProduct(extra)), StorageConflict, "second insert");
    check((await storage.transaction((tx) => tx.getProduct(OTHER, row.id))) === null, "product seen from another household");
  });

  add("memberships list from both ends and delete", async (storage) => {
    const pasta = food(HOME, "category", "Test Pasta");
    const penne = food(HOME, "product", "Test Penne");
    const grain = food(HOME, "category", "Test Grain");
    await storage.transaction(async (tx) => {
      for (const row of [pasta, penne, grain]) {
        await tx.insertFood(row);
      }
      await tx.insertMembership(edge(HOME, pasta, penne));
      await tx.insertMembership(edge(HOME, grain, penne));
    });
    const parents = await storage.transaction((tx) => tx.listParents(HOME, penne.id));
    expectData(parents.map((row) => row.category_id).sort(), [pasta.id, grain.id].sort(), "parents of penne");
    const members = await storage.transaction((tx) => tx.listMembers(HOME, pasta.id));
    expectData(members.map((row) => row.member_id), [penne.id], "members of pasta");
    check(await storage.transaction((tx) => tx.deleteMembership(HOME, pasta.id, penne.id)), "delete of an existing edge");
    check(!(await storage.transaction((tx) => tx.deleteMembership(HOME, pasta.id, penne.id))), "delete of a missing edge");
    expectData((await storage.transaction((tx) => tx.listParents(HOME, penne.id))).map((row) => row.category_id), [grain.id], "parents after delete");
  });

  add("the same membership edge twice conflicts; other households see none", async (storage) => {
    const pasta = food(HOME, "category", "Test Pasta");
    const penne = food(HOME, "product", "Test Penne");
    await storage.transaction(async (tx) => {
      await tx.insertFood(pasta);
      await tx.insertFood(penne);
      await tx.insertMembership(edge(HOME, pasta, penne));
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertMembership(edge(HOME, pasta, penne))), StorageConflict, "second edge");
    expectData(await storage.transaction((tx) => tx.listParents(OTHER, penne.id)), [], "parents seen from another household");
  });

  add("a barcode is unique within a household, not across households", async (storage) => {
    const rice = food(HOME, "product", "Test Rice");
    const beans = food(HOME, "product", "Test Beans");
    const theirs = food(OTHER, "product", "Test Theirs");
    await storage.transaction(async (tx) => {
      for (const row of [rice, beans, theirs]) {
        await tx.insertFood(row);
        await tx.insertProduct(productOf(row));
      }
      await tx.insertBarcode(barcodeOf(HOME, "0000000000001", rice));
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertBarcode(barcodeOf(HOME, "0000000000001", beans))), StorageConflict, "same barcode, same household");
    await storage.transaction((tx) => tx.insertBarcode(barcodeOf(OTHER, "0000000000001", theirs)));
    const found = await storage.transaction((tx) => tx.getBarcode(HOME, Barcode.parse("0000000000001")));
    check(found?.product_id === rice.id, "barcode resolves to the household's own product");
  });

  add("barcodes of a product list, update and delete", async (storage) => {
    const rice = food(HOME, "product", "Test Rice");
    await storage.transaction(async (tx) => {
      await tx.insertFood(rice);
      await tx.insertProduct(productOf(rice));
      await tx.insertBarcode(barcodeOf(HOME, "111", rice));
      await tx.insertBarcode(barcodeOf(HOME, "222", rice, 6));
    });
    const listed = await storage.transaction((tx) => tx.listBarcodes(HOME, rice.id));
    expectData(listed.map((row) => row.barcode).sort(), ["111", "222"], "barcodes of the product");
    const sixPack = { ...barcodeOf(HOME, "111", rice, 6), updated_at: T2 };
    await storage.transaction((tx) => tx.updateBarcode(sixPack));
    expectData(await storage.transaction((tx) => tx.getBarcode(HOME, Barcode.parse("111"))), sixPack, "after update");
    check(await storage.transaction((tx) => tx.deleteBarcode(HOME, Barcode.parse("111"))), "delete of an existing barcode");
    check(!(await storage.transaction((tx) => tx.deleteBarcode(HOME, Barcode.parse("111")))), "delete of a missing barcode");
    await expectThrows(() => storage.transaction((tx) => tx.updateBarcode(sixPack)), StorageNotFound, "update of a missing barcode");
  });

  add("an inheritance choice is replaced, listed and deleted", async (storage) => {
    const penne = food(HOME, "product", "Test Penne");
    const pasta = food(HOME, "category", "Test Pasta");
    const grain = food(HOME, "category", "Test Grain");
    await storage.transaction(async (tx) => {
      for (const row of [penne, pasta, grain]) {
        await tx.insertFood(row);
      }
    });
    const first = choiceOf(HOME, penne, pasta);
    await storage.transaction((tx) => tx.putInheritanceChoice(first));
    const second = { ...choiceOf(HOME, penne, grain), updated_at: T2 };
    await storage.transaction((tx) => tx.putInheritanceChoice(second));
    expectData(await storage.transaction((tx) => tx.getInheritanceChoice(HOME, penne.id, second.setting_key)), second, "replaced choice");
    const other = choiceOf(HOME, penne, pasta, "catalog.density");
    await storage.transaction((tx) => tx.putInheritanceChoice(other));
    const listed = await storage.transaction((tx) => tx.listInheritanceChoices(HOME, penne.id));
    expectData(listed.map((row) => row.setting_key).sort(), ["catalog.density", "stock.shelf_life"], "choices of the food");
    check(await storage.transaction((tx) => tx.deleteInheritanceChoice(HOME, penne.id, second.setting_key)), "delete of an existing choice");
    check(!(await storage.transaction((tx) => tx.deleteInheritanceChoice(HOME, penne.id, second.setting_key))), "delete of a missing choice");
    expectData(await storage.transaction((tx) => tx.listInheritanceChoices(OTHER, penne.id)), [], "choices seen from another household");
  });

  add("a transaction that throws keeps nothing it wrote", async (storage) => {
    const kept = food(HOME, "category", "Test Kept");
    const lost = food(HOME, "category", "Test Lost");
    await storage.transaction((tx) => tx.insertFood(kept));
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertFood(lost);
          await tx.updateFood({ ...kept, updated_at: T2 });
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    check((await storage.transaction((tx) => tx.getFood(HOME, lost.id))) === null, "food written in the failed transaction");
    expectData(await storage.transaction((tx) => tx.getFood(HOME, kept.id)), kept, "food updated in the failed transaction");
  });

  add("a transaction sees its own writes", async (storage) => {
    const row = food(HOME, "category", "Test Pasta");
    const seen = await storage.transaction(async (tx) => {
      await tx.insertFood(row);
      return tx.getFood(HOME, row.id);
    });
    expectData(seen, row, "food read inside the transaction that wrote it");
  });

  add("events are saved, listed oldest first, after an ID and up to a limit", async (storage) => {
    const subject = newId(FoodId);
    const events = [eventOf(HOME, subject, T1), eventOf(HOME, subject, T1), eventOf(HOME, subject, T2)];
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

  add("event data comes back as written", async (storage) => {
    const event: EventRecord = { ...eventOf(HOME, newId(FoodId), T1, "catalog.membership.changed"), data: { member_id: newId(FoodId) } };
    await storage.transaction((tx) => tx.insertEvent(event));
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [event], "listEvents");
  });

  add("households can't see each other's events", async (storage) => {
    const mine = eventOf(HOME, newId(FoodId), T1);
    const theirs = eventOf(OTHER, newId(FoodId), T1);
    const everyones = eventOf(null, newId(FoodId), T1);
    await storage.transaction(async (tx) => {
      await tx.insertEvent(mine);
      await tx.insertEvent(theirs);
      await tx.insertEvent(everyones);
    });
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [mine], "events of one household");
  });

  add("an event ID can be saved once", async (storage) => {
    const event = eventOf(HOME, newId(FoodId), T1);
    await storage.transaction((tx) => tx.insertEvent(event));
    await expectThrows(() => storage.transaction((tx) => tx.insertEvent(event)), StorageConflict, "second insert");
  });

  add("an event is kept or lost with the change it was saved with", async (storage) => {
    const row = food(HOME, "category", "Test Pasta");
    const kept = eventOf(HOME, row.id, T1);
    await storage.transaction(async (tx) => {
      await tx.insertFood(row);
      await tx.insertEvent(kept);
    });
    const lost = eventOf(HOME, row.id, T2);
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertEvent(lost);
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [kept], "events after a failed transaction");
  });

  add("old events of every household are deleted and counted", async (storage) => {
    const old = [eventOf(HOME, newId(FoodId), T1), eventOf(OTHER, newId(FoodId), T1), eventOf(null, newId(FoodId), T1)];
    const recent = eventOf(HOME, newId(FoodId), T2);
    await storage.transaction(async (tx) => {
      for (const event of [...old, recent]) {
        await tx.insertEvent(event);
      }
    });
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 3, "number deleted");
    expectData(await storage.transaction((tx) => tx.listEvents(HOME, null, 10)), [recent], "events left");
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 0, "deleting again");
  });

  return tests;
}
