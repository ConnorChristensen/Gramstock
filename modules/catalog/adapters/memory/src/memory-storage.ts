// The in-memory storage adapter: the catalog's storage port kept in Maps, for tests and for building
// modules that sit on top of the catalog before a database exists. Nothing survives the process.
// Transactions run one at a time; a transaction that throws is rolled back by restoring the Maps.
import type {
  Barcode,
  BarcodeRecord,
  ExternalRefRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  PersonSettingsRecord,
  ProductRecord,
  SettingKey,
} from "@gramstock/catalog-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/catalog-contract/storage";
import type { CatalogStorage, CatalogTransaction } from "@gramstock/catalog-contract/storage";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { FoodId } from "@gramstock/shared/ids";

/** Every table, each a Map from the row's key to the row. Rows are flat, so `{ ...row }` copies one fully. */
interface Tables {
  foods: Map<string, FoodRecord>;
  products: Map<string, ProductRecord>;
  memberships: Map<string, MembershipRecord>;
  barcodes: Map<string, BarcodeRecord>;
  choices: Map<string, InheritanceChoiceRecord>;
  externalRefs: Map<string, ExternalRefRecord>;
  personSettings: Map<string, PersonSettingsRecord>;
  events: Map<string, EventRecord>;
}

function emptyTables(): Tables {
  return { foods: new Map(), products: new Map(), memberships: new Map(), barcodes: new Map(), choices: new Map(), externalRefs: new Map(), personSettings: new Map(), events: new Map() };
}

function copyTable<Row extends object>(table: Map<string, Row>): Map<string, Row> {
  return new Map(Array.from(table, ([key, row]) => [key, { ...row }]));
}

/** An event's data is a nested object, so a copy of the row copies it too. */
function copyEvent(row: EventRecord): EventRecord {
  return { ...row, data: { ...row.data } };
}

function copyEvents(table: Map<string, EventRecord>): Map<string, EventRecord> {
  return new Map(Array.from(table, ([key, row]) => [key, copyEvent(row)]));
}

/** The categories are a list, so a copy of the row copies it too. */
function copyExternalRef(row: ExternalRefRecord): ExternalRefRecord {
  return { ...row, source_categories: row.source_categories === null ? null : [...row.source_categories] };
}

function copyTables(tables: Tables): Tables {
  return {
    foods: copyTable(tables.foods),
    products: copyTable(tables.products),
    memberships: copyTable(tables.memberships),
    barcodes: copyTable(tables.barcodes),
    choices: copyTable(tables.choices),
    externalRefs: new Map(Array.from(tables.externalRefs, ([key, row]) => [key, copyExternalRef(row)])),
    personSettings: copyTable(tables.personSettings),
    events: copyEvents(tables.events),
  };
}

// Keys: a row's own key; the edge and choice keys join two parts with "|", which IDs and setting keys do not contain.
const foodKey = (id: FoodId): string => id;
const edgeKey = (category: FoodId, member: FoodId): string => `${category}|${member}`;
const barcodeKey = (barcode: Barcode): string => barcode;
const externalRefKey = (row: ExternalRefRecord): string => `${row.food_id}|${row.source}|${row.external_id}`;
const choiceKey = (food: FoodId, key: SettingKey): string => `${food}|${key}`;

function insertNew<Row extends object>(table: Map<string, Row>, name: string, key: string, row: Row): void {
  if (table.has(key)) {
    throw new StorageConflict(name);
  }
  table.set(key, { ...row });
}

function replaceExisting<Row extends object>(table: Map<string, Row>, name: string, key: string, row: Row): void {
  if (!table.has(key)) {
    throw new StorageNotFound(name);
  }
  table.set(key, { ...row });
}

function copyOrNull<Row extends object>(row: Row | undefined): Row | null {
  return row === undefined ? null : { ...row };
}

/** Runs a change and returns the resolved promise the port wants. A refusal is thrown at once; every caller awaits inside an async function, so it still arrives as a rejection. */
function done(change: () => void): Promise<void> {
  change();
  return Promise.resolve();
}

function transactionOver(tables: Tables): CatalogTransaction {
  return {
    getFood: (id) => Promise.resolve(copyOrNull(tables.foods.get(foodKey(id)))),
    listFoods: () =>
      Promise.resolve(Array.from(tables.foods.values()).map((row) => ({ ...row }))),
    insertFood: (row) => done(() => {
      insertNew(tables.foods, "catalog_food", foodKey(row.id), row);
    }),
    updateFood: (row) => done(() => {
      replaceExisting(tables.foods, "catalog_food", foodKey(row.id), row);
    }),

    getProduct: (foodId) => Promise.resolve(copyOrNull(tables.products.get(foodKey(foodId)))),
    insertProduct: (row) => done(() => {
      insertNew(tables.products, "catalog_product", foodKey(row.food_id), row);
    }),
    updateProduct: (row) => done(() => {
      replaceExisting(tables.products, "catalog_product", foodKey(row.food_id), row);
    }),

    listParents: (memberId) =>
      Promise.resolve(
        Array.from(tables.memberships.values())
          .filter((row) => row.member_id === memberId)
          .map((row) => ({ ...row })),
      ),
    listMembers: (categoryId) =>
      Promise.resolve(
        Array.from(tables.memberships.values())
          .filter((row) => row.category_id === categoryId)
          .map((row) => ({ ...row })),
      ),
    listMemberships: () => Promise.resolve(Array.from(tables.memberships.values()).map((row) => ({ ...row }))),
    insertMembership: (row) =>
      done(() => {
      insertNew(tables.memberships, "catalog_membership", edgeKey(row.category_id, row.member_id), row);
    }),
    deleteMembership: (categoryId, memberId) =>
      Promise.resolve(tables.memberships.delete(edgeKey(categoryId, memberId))),

    getBarcode: (barcode) => Promise.resolve(copyOrNull(tables.barcodes.get(barcodeKey(barcode)))),
    listAllBarcodes: () => Promise.resolve(Array.from(tables.barcodes.values(), (row) => ({ ...row }))),
    listBarcodes: (productId) =>
      Promise.resolve(
        Array.from(tables.barcodes.values())
          .filter((row) => row.product_id === productId)
          .map((row) => ({ ...row })),
      ),
    insertBarcode: (row) => done(() => {
      insertNew(tables.barcodes, "catalog_barcode", barcodeKey(row.barcode), row);
    }),
    deleteBarcode: (barcode) => Promise.resolve(tables.barcodes.delete(barcodeKey(barcode))),

    listExternalRefs: (foodId) =>
      Promise.resolve(
        Array.from(tables.externalRefs)
          .filter(([, row]) => row.food_id === foodId)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([, row]) => copyExternalRef(row)),
      ),
    listAllExternalRefs: () => Promise.resolve(Array.from(tables.externalRefs.values(), copyExternalRef)),
    insertExternalRef: (row) =>
      done(() => {
        if (tables.externalRefs.has(externalRefKey(row))) {
          throw new StorageConflict("catalog_external_ref");
        }
        tables.externalRefs.set(externalRefKey(row), copyExternalRef(row));
      }),
    updateExternalRef: (row) =>
      done(() => {
        if (!tables.externalRefs.has(externalRefKey(row))) {
          throw new StorageNotFound("catalog_external_ref");
        }
        tables.externalRefs.set(externalRefKey(row), copyExternalRef(row));
      }),

    getInheritanceChoice: (foodId, key) => Promise.resolve(copyOrNull(tables.choices.get(choiceKey(foodId, key)))),
    listInheritanceChoices: (foodId) =>
      Promise.resolve(
        Array.from(tables.choices.values())
          .filter((row) => row.food_id === foodId)
          .map((row) => ({ ...row })),
      ),
    putInheritanceChoice: (row) => {
      tables.choices.set(choiceKey(row.food_id, row.setting_key), { ...row });
      return Promise.resolve();
    },
    deleteInheritanceChoice: (foodId, key) => Promise.resolve(tables.choices.delete(choiceKey(foodId, key))),

    getPersonSettings: (personId) => Promise.resolve(copyOrNull(tables.personSettings.get(personId))),
    putPersonSettings: (row) => {
      tables.personSettings.set(row.person_id, { ...row });
      return Promise.resolve();
    },

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("catalog_event");
        }
        tables.events.set(row.id, copyEvent(row));
      }),
    listEvents: (after, limit) =>
      Promise.resolve(
        Array.from(tables.events.values())
          .filter((row) => (after === null || row.id > after))
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, limit)
          .map(copyEvent),
      ),
    deleteEventsBefore: (cutoff) => {
      let deleted = 0;
      for (const [key, row] of tables.events) {
        if (timestampToMillis(row.occurred_at) < timestampToMillis(cutoff)) {
          tables.events.delete(key);
          deleted += 1;
        }
      }
      return Promise.resolve(deleted);
    },
  };
}

/** A new, empty in-memory storage. */
export function createMemoryStorage(): CatalogStorage {
  let tables = emptyTables();
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: CatalogTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working = copyTables(tables);
        const result = await work(transactionOver(working));
        tables = working; // only reached if `work` didn't throw
        return result;
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
