// The in-memory storage adapter: stock's storage port kept in Maps, for tests and for building on stock
// before a database exists. Nothing survives the process.
// Transactions run one at a time; a transaction that throws is rolled back by restoring the Maps.
import type {
  FoodShelfLifeRecord,
  HouseholdSettingsRecord,
  MovementRecord,
  PackageRecord,
  UntrackedFoodRecord,
} from "@gramstock/stock-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/stock-contract/storage";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { FoodId, HouseholdId, MovementId, PackageId } from "@gramstock/shared/ids";

/** Every table, each a Map from the row's key to the row. Rows are flat, so `{ ...row }` copies one fully. */
interface Tables {
  packages: Map<string, PackageRecord>;
  movements: Map<string, MovementRecord>;
  shelfLives: Map<string, FoodShelfLifeRecord>;
  settings: Map<string, HouseholdSettingsRecord>;
  untracked: Map<string, UntrackedFoodRecord>;
  events: Map<string, EventRecord>;
}

function emptyTables(): Tables {
  return { packages: new Map(), movements: new Map(), shelfLives: new Map(), settings: new Map(), untracked: new Map(), events: new Map() };
}

function copyTable<Row extends object>(table: Map<string, Row>): Map<string, Row> {
  return new Map(Array.from(table, ([key, row]) => [key, { ...row }]));
}

/** An event's data is a nested object, so a copy of the row copies it too. */
function copyEvent(row: EventRecord): EventRecord {
  return { ...row, data: { ...row.data } };
}

function copyTables(tables: Tables): Tables {
  return {
    packages: copyTable(tables.packages),
    movements: copyTable(tables.movements),
    shelfLives: copyTable(tables.shelfLives),
    settings: copyTable(tables.settings),
    untracked: copyTable(tables.untracked),
    events: new Map(Array.from(tables.events, ([key, row]) => [key, copyEvent(row)])),
  };
}

// Keys: a household's rows are told apart by putting its ID first. IDs contain no "|".
const packageKey = (household: HouseholdId, id: PackageId): string => `${household}|${id}`;
const movementKey = (household: HouseholdId, id: MovementId): string => `${household}|${id}`;
const foodKey = (household: HouseholdId, id: FoodId): string => `${household}|${id}`;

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

function byId<Row extends { id: string }>(a: Row, b: Row): number {
  return a.id < b.id ? -1 : 1;
}

function transactionOver(tables: Tables): StockTransaction {
  return {
    getPackage: (household, id) => Promise.resolve(copyOrNull(tables.packages.get(packageKey(household, id)))),
    listPackages: (household, query) =>
      Promise.resolve(
        Array.from(tables.packages.values())
          .filter(
            (row) =>
              row.household_id === household &&
              (query.productIds === null || query.productIds.includes(row.product_id)) &&
              (!query.liveOnly || row.removed_at === null),
          )
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    insertPackage: (row) =>
      done(() => {
        insertNew(tables.packages, "stock_package", packageKey(row.household_id, row.id), row);
      }),
    updatePackage: (row) =>
      done(() => {
        replaceExisting(tables.packages, "stock_package", packageKey(row.household_id, row.id), row);
      }),

    getMovement: (household, id) => Promise.resolve(copyOrNull(tables.movements.get(movementKey(household, id)))),
    listMovements: (household, packageId) =>
      Promise.resolve(
        Array.from(tables.movements.values())
          .filter((row) => row.household_id === household && row.package_id === packageId)
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    insertMovement: (row) =>
      done(() => {
        insertNew(tables.movements, "stock_movement", movementKey(row.household_id, row.id), row);
      }),

    getFoodShelfLife: (household, foodId) => Promise.resolve(copyOrNull(tables.shelfLives.get(foodKey(household, foodId)))),
    listFoodShelfLives: (household, foodIds) =>
      Promise.resolve(
        Array.from(tables.shelfLives.values())
          .filter((row) => row.household_id === household && foodIds.includes(row.food_id))
          .map((row) => ({ ...row })),
      ),
    putFoodShelfLife: (row) => {
      tables.shelfLives.set(foodKey(row.household_id, row.food_id), { ...row });
      return Promise.resolve();
    },
    deleteFoodShelfLife: (household, foodId) => Promise.resolve(tables.shelfLives.delete(foodKey(household, foodId))),

    getHouseholdSettings: (household) => Promise.resolve(copyOrNull(tables.settings.get(household))),
    putHouseholdSettings: (row) => {
      tables.settings.set(row.household_id, { ...row });
      return Promise.resolve();
    },

    getUntrackedFood: (household, foodId) => Promise.resolve(copyOrNull(tables.untracked.get(foodKey(household, foodId)))),
    insertUntrackedFood: (row) =>
      done(() => {
        insertNew(tables.untracked, "stock_untracked_food", foodKey(row.household_id, row.food_id), row);
      }),
    deleteUntrackedFood: (household, foodId) => Promise.resolve(tables.untracked.delete(foodKey(household, foodId))),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("stock_event");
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
export function createMemoryStorage(): StockStorage {
  let tables = emptyTables();
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: StockTransaction) => Promise<Result>): Promise<Result> {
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
