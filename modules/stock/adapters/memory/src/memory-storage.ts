// The in-memory storage adapter: stock's storage port kept in Maps, for tests and for building on stock
// before a database exists. Nothing survives the process.
// Transactions run one at a time; a transaction that throws is rolled back by restoring the Maps.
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
} from "@gramstock/stock-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/stock-contract/storage";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EventId, FoodId, MovementId, PackageId } from "@gramstock/shared/ids";

/** Every table, each a Map from the row's key to the row. Rows are flat, so `{ ...row }` copies one fully. */
interface Tables {
  packages: Map<string, PackageRecord>;
  movements: Map<string, MovementRecord>;
  unknownScans: Map<string, UnknownScanRecord>;
  shortfalls: Map<string, ShortfallRecord>;
  shelfLives: Map<string, FoodShelfLifeRecord>;
  named: Map<string, ShelfLifeRecord>;
  /** The one row of the instance's household, if it was ever saved. */
  settings: HouseholdSettingsRecord | null;
  untracked: Map<string, UntrackedFoodRecord>;
  /** By food: one minimum to a food. */
  keepStocked: Map<string, KeepStockedRecord>;
  events: Map<string, EventRecord>;
  /** The last event handled, by the module that sent it. */
  handled: Map<string, EventId>;
}

function emptyTables(): Tables {
  return { packages: new Map(), movements: new Map(), unknownScans: new Map(), shortfalls: new Map(), shelfLives: new Map(), named: new Map(), settings: null, untracked: new Map(), keepStocked: new Map(), events: new Map(), handled: new Map() };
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
    unknownScans: copyTable(tables.unknownScans),
    shortfalls: copyTable(tables.shortfalls),
    shelfLives: copyTable(tables.shelfLives),
    named: copyTable(tables.named),
    settings: tables.settings === null ? null : { ...tables.settings },
    untracked: copyTable(tables.untracked),
    keepStocked: copyTable(tables.keepStocked),
    events: new Map(Array.from(tables.events, ([key, row]) => [key, copyEvent(row)])),
    handled: new Map(tables.handled),
  };
}

// Keys: a row's own ID.
const packageKey = (id: PackageId): string => id;
const movementKey = (id: MovementId): string => id;
const foodKey = (id: FoodId): string => id;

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
    getPackage: (id) => Promise.resolve(copyOrNull(tables.packages.get(packageKey(id)))),
    listPackages: (query) =>
      Promise.resolve(
        Array.from(tables.packages.values())
          .filter(
            (row) =>
              (query.productIds === null || query.productIds.includes(row.product_id)) &&
              (!query.liveOnly || row.removed_at === null),
          )
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    listCookPackages: (cookId) =>
      Promise.resolve(
        Array.from(tables.packages.values())
          .filter((row) => row.cook_id === cookId)
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    insertPackage: (row) =>
      done(() => {
        insertNew(tables.packages, "stock_package", packageKey(row.id), row);
      }),
    updatePackage: (row) =>
      done(() => {
        replaceExisting(tables.packages, "stock_package", packageKey(row.id), row);
      }),

    getMovement: (id) => Promise.resolve(copyOrNull(tables.movements.get(movementKey(id)))),
    listMovements: (packageId) =>
      Promise.resolve(
        Array.from(tables.movements.values())
          .filter((row) => row.package_id === packageId)
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    insertMovement: (row) =>
      done(() => {
        insertNew(tables.movements, "stock_movement", movementKey(row.id), row);
      }),

    listCookMovements: (cookId) =>
      Promise.resolve(
        Array.from(tables.movements.values())
          .filter((row) => row.cook_id === cookId)
          .sort(byId)
          .map((row) => ({ ...row })),
      ),

    listShortfalls: (query) =>
      Promise.resolve(
        Array.from(tables.shortfalls.values())
          .filter(
            (row) =>
              (query.cookId === null || row.cook_id === query.cookId) &&
              (query.foodIds === null || query.foodIds.includes(row.food_id)) &&
              (!query.unresolvedOnly || row.resolved_at === null),
          )
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    insertShortfall: (row) =>
      done(() => {
        insertNew(tables.shortfalls, "stock_shortfall", row.id, row);
      }),
    updateShortfall: (row) =>
      done(() => {
        replaceExisting(tables.shortfalls, "stock_shortfall", row.id, row);
      }),

    listAddsSince: (since) =>
      Promise.resolve(
        Array.from(tables.movements.values())
          .filter((row) => row.kind === "add" && timestampToMillis(row.occurred_at) >= timestampToMillis(since))
          .sort(byId)
          .map((row) => ({ ...row })),
      ),

    getUnknownScan: (id) => Promise.resolve(copyOrNull(tables.unknownScans.get(id))),
    insertUnknownScan: (row) =>
      done(() => {
        insertNew(tables.unknownScans, "stock_unknown_scan", row.id, row);
      }),
    listUnknownScansSince: (since) =>
      Promise.resolve(
        Array.from(tables.unknownScans.values())
          .filter((row) => timestampToMillis(row.occurred_at) >= timestampToMillis(since))
          .sort(byId)
          .map((row) => ({ ...row })),
      ),
    deleteUnknownScansBefore: (cutoff) =>
      done(() => {
        for (const [key, row] of tables.unknownScans) {
          if (timestampToMillis(row.occurred_at) < timestampToMillis(cutoff)) {
            tables.unknownScans.delete(key);
          }
        }
      }),

    getShelfLife: (id) => Promise.resolve(copyOrNull(tables.named.get(id))),
    listShelfLives: () => Promise.resolve(Array.from(tables.named.values(), (row) => ({ ...row })).sort((a, b) => (a.id < b.id ? -1 : 1))),
    putShelfLife: (row) => {
      tables.named.set(row.id, { ...row });
      return Promise.resolve();
    },
    deleteShelfLife: (id) => Promise.resolve(tables.named.delete(id)),

    getFoodShelfLife: (foodId) => Promise.resolve(copyOrNull(tables.shelfLives.get(foodKey(foodId)))),
    listFoodShelfLives: () => Promise.resolve(Array.from(tables.shelfLives.values(), (row) => ({ ...row })).sort((a, b) => (a.food_id < b.food_id ? -1 : 1))),
    putFoodShelfLife: (row) => {
      tables.shelfLives.set(foodKey(row.food_id), { ...row });
      return Promise.resolve();
    },
    deleteFoodShelfLife: (foodId) => Promise.resolve(tables.shelfLives.delete(foodKey(foodId))),

    getHouseholdSettings: () => Promise.resolve(copyOrNull(tables.settings ?? undefined)),
    putHouseholdSettings: (row) => {
      tables.settings = { ...row };
      return Promise.resolve();
    },

    getKeepStocked: (foodId) => Promise.resolve(copyOrNull(tables.keepStocked.get(foodKey(foodId)))),
    listKeepStocked: () => Promise.resolve(Array.from(tables.keepStocked.values(), (row) => ({ ...row })).sort((a, b) => (a.id < b.id ? -1 : 1))),
    insertKeepStocked: (row) =>
      Promise.resolve().then(() => {
        insertNew(tables.keepStocked, "stock_keep_stocked", foodKey(row.food_id), row);
      }),
    updateKeepStocked: (row) =>
      Promise.resolve().then(() => {
        if (tables.keepStocked.get(foodKey(row.food_id))?.id !== row.id) {
          throw new StorageNotFound("stock_keep_stocked");
        }
        tables.keepStocked.set(foodKey(row.food_id), { ...row });
      }),
    deleteKeepStocked: (foodId) => Promise.resolve(tables.keepStocked.delete(foodKey(foodId))),

    getUntrackedFood: (foodId) => Promise.resolve(copyOrNull(tables.untracked.get(foodKey(foodId)))),
    insertUntrackedFood: (row) =>
      done(() => {
        insertNew(tables.untracked, "stock_untracked_food", foodKey(row.food_id), row);
      }),
    deleteUntrackedFood: (foodId) => Promise.resolve(tables.untracked.delete(foodKey(foodId))),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("stock_event");
        }
        tables.events.set(row.id, copyEvent(row));
      }),
    getLastHandled: (source) => Promise.resolve(tables.handled.get(source) ?? null),
    putLastHandled: (source, id) => {
      tables.handled.set(source, id);
      return Promise.resolve();
    },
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
