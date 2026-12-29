// The storage test suite every catalog adapter must pass (ERD section 2). It is a list of named tests
// that need no test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { gram } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, ExternalRefId, FoodId, newId, PersonId } from "@gramstock/shared/ids";
import { Barcode, FoodName, ProductBrand, ProductNameFormat, SettingKey } from "./records.ts";
import type {
  BarcodeRecord,
  ExternalRefRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  PersonSettingsRecord,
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

function food(kind: "product" | "category", name: string): FoodRecord {
  return {
    id: newId(FoodId),
    kind,
    name: FoodName.parse(name),
    measure: "g",
    density_g_per_ml: null,
    density_source: null, special: null,
    archived_at: null,
    created_at: T1,
    updated_at: T1,
  };
}

function productOf(row: FoodRecord): ProductRecord {
  return {
    food_id: row.id,
    brand: ProductBrand.parse("Test Brand"),
    package_size: gram.of(500),
    loose: false,
    prepared: false,
    listed: true,
    created_at: T1,
    updated_at: T1,
  };
}

function edge(category: FoodRecord, member: FoodRecord): MembershipRecord {
  return { category_id: category.id, member_id: member.id, created_at: T1, updated_at: T1 };
}

function barcodeOf(code: string, product: FoodRecord): BarcodeRecord {
  return {
    barcode: Barcode.parse(code),
    product_id: product.id,
    created_at: T1,
    updated_at: T1,
  };
}

function refOf(row: FoodRecord, externalId: string): ExternalRefRecord {
  return {
    id: newId(ExternalRefId),
    food_id: row.id,
    source: "open_food_facts",
    external_id: externalId,
    name_language: null,
    source_categories: ["en:test-colas"],
    fetched_at: T1,
    created_at: T1,
    updated_at: T1,
  };
}

function eventOf(subject: FoodId, at: Timestamp, type = "catalog.food.created"): EventRecord {
  return { id: newId(EventId), type, subject, data: {}, occurred_at: at };
}

function choiceOf(foodRow: FoodRecord, category: FoodRecord, key = "stock.shelf_life"): InheritanceChoiceRecord {
  return {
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
    const row = food("category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    expectData(await storage.transaction((tx) => tx.getFood(row.id)), row, "getFood");
    expectData(await storage.transaction((tx) => tx.listFoods()), [row], "listFoods");
  });

  add("a missing food reads as null", async (storage) => {
    check((await storage.transaction((tx) => tx.getFood(newId(FoodId)))) === null, "getFood of a missing food");
  });

  add("inserting a food with an existing ID conflicts", async (storage) => {
    const row = food("category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    await expectThrows(() => storage.transaction((tx) => tx.insertFood(row)), StorageConflict, "second insert");
  });

  add("updating a food replaces it; updating a missing one is not found", async (storage) => {
    const row = food("category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    const renamed = { ...row, name: FoodName.parse("Test Noodles"), updated_at: T2 };
    await storage.transaction((tx) => tx.updateFood(renamed));
    expectData(await storage.transaction((tx) => tx.getFood(row.id)), renamed, "after update");
    await expectThrows(() => storage.transaction((tx) => tx.updateFood(food("category", "Missing"))), StorageNotFound, "update of a missing food");
  });

  add("rows returned are copies", async (storage) => {
    const row = food("category", "Test Pasta");
    await storage.transaction((tx) => tx.insertFood(row));
    const read = await storage.transaction((tx) => tx.getFood(row.id));
    check(read !== null, "food exists");
    if (read !== null) {
      read.updated_at = T2;
    }
    expectData(await storage.transaction((tx) => tx.getFood(row.id)), row, "stored food after changing a copy");
  });

  add("a product is read back, and updated", async (storage) => {
    const row = food("product", "Test Rice 500 g");
    const extra = productOf(row);
    await storage.transaction(async (tx) => {
      await tx.insertFood(row);
      await tx.insertProduct(extra);
    });
    expectData(await storage.transaction((tx) => tx.getProduct(row.id)), extra, "getProduct");
    const changed = { ...extra, brand: null, prepared: true, listed: false, updated_at: T2 };
    await storage.transaction((tx) => tx.updateProduct(changed));
    expectData(await storage.transaction((tx) => tx.getProduct(row.id)), changed, "after update");
    await expectThrows(() => storage.transaction((tx) => tx.insertProduct(extra)), StorageConflict, "second insert");
  });

  add("memberships list from both ends and delete", async (storage) => {
    const pasta = food("category", "Test Pasta");
    const penne = food("product", "Test Penne");
    const grain = food("category", "Test Grain");
    await storage.transaction(async (tx) => {
      for (const row of [pasta, penne, grain]) {
        await tx.insertFood(row);
      }
      await tx.insertMembership(edge(pasta, penne));
      await tx.insertMembership(edge(grain, penne));
    });
    const parents = await storage.transaction((tx) => tx.listParents(penne.id));
    expectData(parents.map((row) => row.category_id).sort(), [pasta.id, grain.id].sort(), "parents of penne");
    const members = await storage.transaction((tx) => tx.listMembers(pasta.id));
    expectData(members.map((row) => row.member_id), [penne.id], "members of pasta");
    const all = await storage.transaction((tx) => tx.listMemberships());
    expectData(all.map((row) => row.category_id).sort(), [pasta.id, grain.id].sort(), "every edge");
    check(await storage.transaction((tx) => tx.deleteMembership(pasta.id, penne.id)), "delete of an existing edge");
    check(!(await storage.transaction((tx) => tx.deleteMembership(pasta.id, penne.id))), "delete of a missing edge");
    expectData((await storage.transaction((tx) => tx.listParents(penne.id))).map((row) => row.category_id), [grain.id], "parents after delete");
  });

  add("the same membership edge twice conflicts", async (storage) => {
    const pasta = food("category", "Test Pasta");
    const penne = food("product", "Test Penne");
    await storage.transaction(async (tx) => {
      await tx.insertFood(pasta);
      await tx.insertFood(penne);
      await tx.insertMembership(edge(pasta, penne));
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertMembership(edge(pasta, penne))), StorageConflict, "second edge");
  });

  add("a barcode is unique", async (storage) => {
    const rice = food("product", "Test Rice");
    const beans = food("product", "Test Beans");
    await storage.transaction(async (tx) => {
      for (const row of [rice, beans]) {
        await tx.insertFood(row);
        await tx.insertProduct(productOf(row));
      }
      await tx.insertBarcode(barcodeOf("0000000000001", rice));
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertBarcode(barcodeOf("0000000000001", beans))), StorageConflict, "same barcode");
    const found = await storage.transaction((tx) => tx.getBarcode(Barcode.parse("0000000000001")));
    check(found?.product_id === rice.id, "barcode resolves to its product");
  });

  add("barcodes list per product and all together, and delete", async (storage) => {
    const rice = food("product", "Test Rice");
    const beans = food("product", "Test Beans");
    await storage.transaction(async (tx) => {
      for (const row of [rice, beans]) {
        await tx.insertFood(row);
        await tx.insertProduct(productOf(row));
      }
      await tx.insertBarcode(barcodeOf("111", rice));
      await tx.insertBarcode(barcodeOf("222", rice));
      await tx.insertBarcode(barcodeOf("333", beans));
    });
    const listed = await storage.transaction((tx) => tx.listBarcodes(rice.id));
    expectData(listed.map((row) => row.barcode).sort(), ["111", "222"], "barcodes of the product");
    const all = await storage.transaction((tx) => tx.listAllBarcodes());
    expectData(all.map((row) => row.barcode).sort(), ["111", "222", "333"], "every barcode");
    check(await storage.transaction((tx) => tx.deleteBarcode(Barcode.parse("111"))), "delete of an existing barcode");
    check(!(await storage.transaction((tx) => tx.deleteBarcode(Barcode.parse("111")))), "delete of a missing barcode");
  });

  add("external references list per food, update, and are one per source and ID", async (storage) => {
    const rice = food("product", "Test Rice");
    const second = refOf(rice, "222");
    const first = { ...refOf(rice, "111"), name_language: "de", source_categories: null };
    await storage.transaction(async (tx) => {
      await tx.insertFood(rice);
      await tx.insertExternalRef(second);
      await tx.insertExternalRef(first);
    });
    expectData(await storage.transaction((tx) => tx.listExternalRefs(rice.id)), [first, second], "refs by ID there");
    expectData(await storage.transaction((tx) => tx.listExternalRefs(newId(FoodId))), [], "another food's");
    expectData((await storage.transaction((tx) => tx.listAllExternalRefs())).toSorted((a, b) => (a.external_id < b.external_id ? -1 : 1)), [first, second], "all refs");
    await expectThrows(() => storage.transaction((tx) => tx.insertExternalRef(refOf(rice, "111"))), StorageConflict, "same source and ID");
    const later = { ...second, source_categories: [], fetched_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updateExternalRef(later));
    expectData(await storage.transaction((tx) => tx.listExternalRefs(rice.id)), [first, later], "after update");
    await expectThrows(() => storage.transaction((tx) => tx.updateExternalRef(refOf(rice, "333"))), StorageNotFound, "update of a missing ref");
  });

  add("an inheritance choice is replaced, listed and deleted", async (storage) => {
    const penne = food("product", "Test Penne");
    const pasta = food("category", "Test Pasta");
    const grain = food("category", "Test Grain");
    await storage.transaction(async (tx) => {
      for (const row of [penne, pasta, grain]) {
        await tx.insertFood(row);
      }
    });
    const first = choiceOf(penne, pasta);
    await storage.transaction((tx) => tx.putInheritanceChoice(first));
    const second = { ...choiceOf(penne, grain), updated_at: T2 };
    await storage.transaction((tx) => tx.putInheritanceChoice(second));
    expectData(await storage.transaction((tx) => tx.getInheritanceChoice(penne.id, second.setting_key)), second, "replaced choice");
    const other = choiceOf(penne, pasta, "catalog.density");
    await storage.transaction((tx) => tx.putInheritanceChoice(other));
    const listed = await storage.transaction((tx) => tx.listInheritanceChoices(penne.id));
    expectData(listed.map((row) => row.setting_key).sort(), ["catalog.density", "stock.shelf_life"], "choices of the food");
    check(await storage.transaction((tx) => tx.deleteInheritanceChoice(penne.id, second.setting_key)), "delete of an existing choice");
    check(!(await storage.transaction((tx) => tx.deleteInheritanceChoice(penne.id, second.setting_key))), "delete of a missing choice");
  });

  add("a person's settings are inserted, replaced and kept apart", async (storage) => {
    const person = newId(PersonId);
    const row: PersonSettingsRecord = { person_id: person, product_name_format: ProductNameFormat.parse("{name}"), created_at: T1, updated_at: T1 };
    const replaced: PersonSettingsRecord = { ...row, product_name_format: ProductNameFormat.parse("{brand} {name}"), updated_at: T2 };
    expectData(await storage.transaction((tx) => tx.getPersonSettings(person)), null, "before");
    await storage.transaction((tx) => tx.putPersonSettings(row));
    expectData(await storage.transaction((tx) => tx.getPersonSettings(person)), row, "inserted");
    await storage.transaction((tx) => tx.putPersonSettings(replaced));
    expectData(await storage.transaction((tx) => tx.getPersonSettings(person)), replaced, "replaced");
    expectData(await storage.transaction((tx) => tx.getPersonSettings(newId(PersonId))), null, "someone else");
  });

  add("a transaction that throws keeps nothing it wrote", async (storage) => {
    const kept = food("category", "Test Kept");
    const lost = food("category", "Test Lost");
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
    check((await storage.transaction((tx) => tx.getFood(lost.id))) === null, "food written in the failed transaction");
    expectData(await storage.transaction((tx) => tx.getFood(kept.id)), kept, "food updated in the failed transaction");
  });

  add("a transaction sees its own writes", async (storage) => {
    const row = food("category", "Test Pasta");
    const seen = await storage.transaction(async (tx) => {
      await tx.insertFood(row);
      return tx.getFood(row.id);
    });
    expectData(seen, row, "food read inside the transaction that wrote it");
  });

  add("events are saved, listed oldest first, after an ID and up to a limit", async (storage) => {
    const subject = newId(FoodId);
    const events = [eventOf(subject, T1), eventOf(subject, T1), eventOf(subject, T2)];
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

  add("event data comes back as written", async (storage) => {
    const event: EventRecord = { ...eventOf(newId(FoodId), T1, "catalog.membership.changed"), data: { member_id: newId(FoodId) } };
    await storage.transaction((tx) => tx.insertEvent(event));
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), [event], "listEvents");
  });

  add("an event ID can be saved once", async (storage) => {
    const event = eventOf(newId(FoodId), T1);
    await storage.transaction((tx) => tx.insertEvent(event));
    await expectThrows(() => storage.transaction((tx) => tx.insertEvent(event)), StorageConflict, "second insert");
  });

  add("an event is kept or lost with the change it was saved with", async (storage) => {
    const row = food("category", "Test Pasta");
    const kept = eventOf(row.id, T1);
    await storage.transaction(async (tx) => {
      await tx.insertFood(row);
      await tx.insertEvent(kept);
    });
    const lost = eventOf(row.id, T2);
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertEvent(lost);
          throw new SuiteFailure("on purpose");
        }),
      SuiteFailure,
      "the transaction",
    );
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), [kept], "events after a failed transaction");
  });

  add("old events are deleted and counted", async (storage) => {
    const old = [eventOf(newId(FoodId), T1), eventOf(newId(FoodId), T1), eventOf(newId(FoodId), T1)];
    const recent = eventOf(newId(FoodId), T2);
    await storage.transaction(async (tx) => {
      for (const event of [...old, recent]) {
        await tx.insertEvent(event);
      }
    });
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 3, "number deleted");
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), [recent], "events left");
    check((await storage.transaction((tx) => tx.deleteEventsBefore(T2))) === 0, "deleting again");
  });

  return tests;
}
