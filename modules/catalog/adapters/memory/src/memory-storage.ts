// The in-memory storage adapter: the catalog's storage port kept in Maps, for tests and for building
// modules that sit on top of the catalog before a database exists. Nothing survives the process.
// Transactions run one at a time; a transaction that throws is rolled back by restoring the Maps.
import type {
  Barcode,
  BarcodeRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  ProductRecord,
  SettingKey,
} from "@gramstock/catalog-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/catalog-contract/storage";
import type { CatalogStorage, CatalogTransaction } from "@gramstock/catalog-contract/storage";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { FoodId, HouseholdId } from "@gramstock/shared/ids";

/** Every table, each a Map from the row's key to the row. Rows are flat, so `{ ...row }` copies one fully. */
interface Tables {
  foods: Map<string, FoodRecord>;
  products: Map<string, ProductRecord>;
  memberships: Map<string, MembershipRecord>;
  barcodes: Map<string, BarcodeRecord>;
  choices: Map<string, InheritanceChoiceRecord>;
  events: Map<string, EventRecord>;
}

function emptyTables(): Tables {
  return { foods: new Map(), products: new Map(), memberships: new Map(), barcodes: new Map(), choices: new Map(), events: new Map() };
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

function copyTables(tables: Tables): Tables {
  return {
    foods: copyTable(tables.foods),
    products: copyTable(tables.products),
    memberships: copyTable(tables.memberships),
    barcodes: copyTable(tables.barcodes),
    choices: copyTable(tables.choices),
    events: copyEvents(tables.events),
  };
}

// Keys: a household's rows are told apart by putting its ID first. IDs and barcodes contain no "|".
const foodKey = (household: HouseholdId, id: FoodId): string => `${household}|${id}`;
const edgeKey = (household: HouseholdId, category: FoodId, member: FoodId): string => `${household}|${category}|${member}`;
const barcodeKey = (household: HouseholdId, barcode: Barcode): string => `${household}|${barcode}`;
const choiceKey = (household: HouseholdId, food: FoodId, key: SettingKey): string => `${household}|${food}|${key}`;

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
    getFood: (household, id) => Promise.resolve(copyOrNull(tables.foods.get(foodKey(household, id)))),
    listFoods: (household) =>
      Promise.resolve(Array.from(tables.foods.values()).filter((row) => row.household_id === household).map((row) => ({ ...row }))),
    insertFood: (row) => done(() => {
      insertNew(tables.foods, "catalog_food", foodKey(row.household_id, row.id), row);
    }),
    updateFood: (row) => done(() => {
      replaceExisting(tables.foods, "catalog_food", foodKey(row.household_id, row.id), row);
    }),

    getProduct: (household, foodId) => Promise.resolve(copyOrNull(tables.products.get(foodKey(household, foodId)))),
    insertProduct: (row) => done(() => {
      insertNew(tables.products, "catalog_product", foodKey(row.household_id, row.food_id), row);
    }),
    updateProduct: (row) => done(() => {
      replaceExisting(tables.products, "catalog_product", foodKey(row.household_id, row.food_id), row);
    }),

    listParents: (household, memberId) =>
      Promise.resolve(
        Array.from(tables.memberships.values())
          .filter((row) => row.household_id === household && row.member_id === memberId)
          .map((row) => ({ ...row })),
      ),
    listMembers: (household, categoryId) =>
      Promise.resolve(
        Array.from(tables.memberships.values())
          .filter((row) => row.household_id === household && row.category_id === categoryId)
          .map((row) => ({ ...row })),
      ),
    insertMembership: (row) =>
      done(() => {
      insertNew(tables.memberships, "catalog_membership", edgeKey(row.household_id, row.category_id, row.member_id), row);
    }),
    deleteMembership: (household, categoryId, memberId) =>
      Promise.resolve(tables.memberships.delete(edgeKey(household, categoryId, memberId))),

    getBarcode: (household, barcode) => Promise.resolve(copyOrNull(tables.barcodes.get(barcodeKey(household, barcode)))),
    listBarcodes: (household, productId) =>
      Promise.resolve(
        Array.from(tables.barcodes.values())
          .filter((row) => row.household_id === household && row.product_id === productId)
          .map((row) => ({ ...row })),
      ),
    insertBarcode: (row) => done(() => {
      insertNew(tables.barcodes, "catalog_barcode", barcodeKey(row.household_id, row.barcode), row);
    }),
    updateBarcode: (row) => done(() => {
      replaceExisting(tables.barcodes, "catalog_barcode", barcodeKey(row.household_id, row.barcode), row);
    }),
    deleteBarcode: (household, barcode) => Promise.resolve(tables.barcodes.delete(barcodeKey(household, barcode))),

    getInheritanceChoice: (household, foodId, key) => Promise.resolve(copyOrNull(tables.choices.get(choiceKey(household, foodId, key)))),
    listInheritanceChoices: (household, foodId) =>
      Promise.resolve(
        Array.from(tables.choices.values())
          .filter((row) => row.household_id === household && row.food_id === foodId)
          .map((row) => ({ ...row })),
      ),
    putInheritanceChoice: (row) => {
      tables.choices.set(choiceKey(row.household_id, row.food_id, row.setting_key), { ...row });
      return Promise.resolve();
    },
    deleteInheritanceChoice: (household, foodId, key) => Promise.resolve(tables.choices.delete(choiceKey(household, foodId, key))),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("catalog_event");
        }
        tables.events.set(row.id, copyEvent(row));
      }),
    listEvents: (household, after, limit) =>
      Promise.resolve(
        Array.from(tables.events.values())
          .filter((row) => row.household_id === household && (after === null || row.id > after))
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
