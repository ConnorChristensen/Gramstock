// Stock's storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it
// a Drizzle database (`drizzle-orm/bun-sqlite` on Bun, `drizzle-orm/better-sqlite3` on Node.js), already
// migrated with the migrations in `drizzle/` and with foreign keys switched on, so the same code runs
// wherever Drizzle's synchronous SQLite drivers do.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`
// (the work awaits between statements, so without it two transactions on one connection would interleave).
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like
// any other input (ERD section 11). Lists come back ordered by ID, which is creation order for UUIDv7.
import { and, asc, eq, gt, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import {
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
import { EventData, EventRecord } from "@gramstock/shared/events";
import { EventId } from "@gramstock/shared/ids";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { stockEvent, stockFoodShelfLife, stockHouseholdSettings, stockKeepStocked, stockMovement, stockPackage, stockShelfLife, stockShortfall, stockSubscription, stockUnknownScan, stockUntrackedFood } from "./schema.ts";

/** A Drizzle SQLite database with a synchronous driver (`bun:sqlite`, better-sqlite3). */
export type SqliteDatabase = SQLiteAsyncDatabase<"sync", unknown>;

export interface SqliteStorageOptions {
  /**
   * Makes transactions wait for each other. Give every adapter that shares this connection the same one;
   * without it, the adapter queues only its own, which is right only when it is the connection's one user.
   */
  readonly serialize?: Serializer;
}

const ForeignKeysPragma = z.array(z.object({ foreign_keys: z.number() }));

/** Runs a synchronous database call so that a failure arrives as a rejection, as the port promises. */
/** The household settings are one row, with this ID. */
const SETTINGS_ROW = 1;

function run<Result>(work: () => Result): Promise<Result> {
  return Promise.resolve().then(work);
}

/** A row from before shelf lives had names has no pick: it is asked for the date each time, with use by if it said so. */
function pickOf(row: typeof stockFoodShelfLife.$inferSelect): FoodShelfLifeRecord {
  const asked = row.date_type === "use_by" ? "use_by" : "best_before";
  return FoodShelfLifeRecord.parse({ ...row, date_type: row.shelf_life_id === null ? asked : null });
}

function first<Row>(rows: readonly Row[]): Row | null {
  return rows[0] ?? null;
}

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): StockStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("stock's SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const tx: StockTransaction = {
    getPackage: (id) =>
      run(() => {
        const row = first(db.select().from(stockPackage).where(eq(stockPackage.id, id)).all());
        return row === null ? null : PackageRecord.parse(row);
      }),
    listPackages: (query) =>
      run(() => {
        if (query.productIds !== null && query.productIds.length === 0) {
          return [];
        }
        return db
          .select()
          .from(stockPackage)
          .where(
            and(
              query.productIds === null ? undefined : inArray(stockPackage.product_id, [...query.productIds]),
              query.liveOnly ? isNull(stockPackage.removed_at) : undefined,
            ),
          )
          .orderBy(asc(stockPackage.id))
          .all()
          .map((row) => PackageRecord.parse(row));
      }),
    listCookPackages: (cookId) =>
      run(() =>
        db
          .select()
          .from(stockPackage)
          .where(eq(stockPackage.cook_id, cookId))
          .orderBy(asc(stockPackage.id))
          .all()
          .map((row) => PackageRecord.parse(row)),
      ),
    insertPackage: (row) =>
      run(() => {
        const made = db.insert(stockPackage).values(row).onConflictDoNothing().returning({ id: stockPackage.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_package");
        }
      }),
    updatePackage: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(stockPackage).set(changes).where(eq(stockPackage.id, id)).returning({ id: stockPackage.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("stock_package");
        }
      }),

    getMovement: (id) =>
      run(() => {
        const row = first(db.select().from(stockMovement).where(eq(stockMovement.id, id)).all());
        return row === null ? null : MovementRecord.parse(row);
      }),
    listMovements: (packageId) =>
      run(() =>
        db
          .select()
          .from(stockMovement)
          .where(eq(stockMovement.package_id, packageId))
          .orderBy(asc(stockMovement.id))
          .all()
          .map((row) => MovementRecord.parse(row)),
      ),
    insertMovement: (row) =>
      run(() => {
        const made = db.insert(stockMovement).values(row).onConflictDoNothing().returning({ id: stockMovement.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_movement");
        }
      }),

    listCookMovements: (cookId) =>
      run(() =>
        db
          .select()
          .from(stockMovement)
          .where(eq(stockMovement.cook_id, cookId))
          .orderBy(asc(stockMovement.id))
          .all()
          .map((row) => MovementRecord.parse(row)),
      ),

    listShortfalls: (query) =>
      run(() => {
        if (query.foodIds !== null && query.foodIds.length === 0) {
          return [];
        }
        return db
          .select()
          .from(stockShortfall)
          .where(
            and(
              query.cookId === null ? undefined : eq(stockShortfall.cook_id, query.cookId),
              query.foodIds === null ? undefined : inArray(stockShortfall.food_id, [...query.foodIds]),
              query.unresolvedOnly ? isNull(stockShortfall.resolved_at) : undefined,
            ),
          )
          .orderBy(asc(stockShortfall.id))
          .all()
          .map((row) => ShortfallRecord.parse(row));
      }),
    insertShortfall: (row) =>
      run(() => {
        const made = db.insert(stockShortfall).values(row).onConflictDoNothing().returning({ id: stockShortfall.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_shortfall");
        }
      }),
    updateShortfall: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(stockShortfall).set(changes).where(eq(stockShortfall.id, id)).returning({ id: stockShortfall.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("stock_shortfall");
        }
      }),

    listAddsSince: (since) =>
      run(() =>
        db
          .select()
          .from(stockMovement)
          .where(and(eq(stockMovement.kind, "add"), gte(stockMovement.occurred_at, since)))
          .orderBy(asc(stockMovement.id))
          .all()
          .map((row) => MovementRecord.parse(row)),
      ),

    getUnknownScan: (id) =>
      run(() => {
        const row = first(db.select().from(stockUnknownScan).where(eq(stockUnknownScan.id, id)).all());
        return row === null ? null : UnknownScanRecord.parse(row);
      }),
    insertUnknownScan: (row) =>
      run(() => {
        const made = db.insert(stockUnknownScan).values(row).onConflictDoNothing().returning({ id: stockUnknownScan.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_unknown_scan");
        }
      }),
    listUnknownScansSince: (since) =>
      run(() =>
        db
          .select()
          .from(stockUnknownScan)
          .where(gte(stockUnknownScan.occurred_at, since))
          .orderBy(asc(stockUnknownScan.id))
          .all()
          .map((row) => UnknownScanRecord.parse(row)),
      ),
    deleteUnknownScansBefore: (cutoff) =>
      run(() => {
        db.delete(stockUnknownScan).where(lt(stockUnknownScan.occurred_at, cutoff)).run();
      }),

    getShelfLife: (id) =>
      run(() => {
        const row = first(db.select().from(stockShelfLife).where(eq(stockShelfLife.id, id)).all());
        return row === null ? null : ShelfLifeRecord.parse(row);
      }),
    listShelfLives: () => run(() => db.select().from(stockShelfLife).orderBy(stockShelfLife.id).all().map((row) => ShelfLifeRecord.parse(row))),
    putShelfLife: (row) =>
      run(() => {
        const { id: _id, ...changes } = row;
        db.insert(stockShelfLife).values(row).onConflictDoUpdate({ target: stockShelfLife.id, set: changes }).run();
      }),
    deleteShelfLife: (id) => run(() => db.delete(stockShelfLife).where(eq(stockShelfLife.id, id)).returning({ id: stockShelfLife.id }).all().length > 0),

    getFoodShelfLife: (foodId) =>
      run(() => {
        const row = first(db.select().from(stockFoodShelfLife).where(eq(stockFoodShelfLife.food_id, foodId)).all());
        return row === null ? null : pickOf(row);
      }),
    listFoodShelfLives: () => run(() => db.select().from(stockFoodShelfLife).orderBy(stockFoodShelfLife.food_id).all().map(pickOf)),
    putFoodShelfLife: (row) =>
      run(() => {
        const { food_id: _food, ...changes } = row;
        db.insert(stockFoodShelfLife)
          .values(row)
          .onConflictDoUpdate({ target: stockFoodShelfLife.food_id, set: changes })
          .run();
      }),
    deleteFoodShelfLife: (foodId) =>
      run(
        () =>
          db
            .delete(stockFoodShelfLife)
            .where(eq(stockFoodShelfLife.food_id, foodId))
            .returning({ id: stockFoodShelfLife.food_id })
            .all().length > 0,
      ),

    getHouseholdSettings: () =>
      run(() => {
        const row = first(db.select().from(stockHouseholdSettings).where(eq(stockHouseholdSettings.id, SETTINGS_ROW)).all());
        return row === null ? null : HouseholdSettingsRecord.parse(row);
      }),
    putHouseholdSettings: (row) =>
      run(() => {
        db.insert(stockHouseholdSettings).values({ id: SETTINGS_ROW, ...row }).onConflictDoUpdate({ target: stockHouseholdSettings.id, set: row }).run();
      }),

    getKeepStocked: (foodId) =>
      run(() => {
        const row = first(db.select().from(stockKeepStocked).where(eq(stockKeepStocked.food_id, foodId)).all());
        return row === null ? null : KeepStockedRecord.parse(row);
      }),
    listKeepStocked: () => run(() => db.select().from(stockKeepStocked).orderBy(asc(stockKeepStocked.id)).all().map((row) => KeepStockedRecord.parse(row))),
    insertKeepStocked: (row) =>
      run(() => {
        const made = db.insert(stockKeepStocked).values(row).onConflictDoNothing().returning({ id: stockKeepStocked.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_keep_stocked");
        }
      }),
    updateKeepStocked: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(stockKeepStocked).set(changes).where(eq(stockKeepStocked.id, id)).returning({ id: stockKeepStocked.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("stock_keep_stocked");
        }
      }),
    deleteKeepStocked: (foodId) => run(() => db.delete(stockKeepStocked).where(eq(stockKeepStocked.food_id, foodId)).returning({ id: stockKeepStocked.id }).all().length > 0),

    getUntrackedFood: (foodId) =>
      run(() => {
        const row = first(db.select().from(stockUntrackedFood).where(eq(stockUntrackedFood.food_id, foodId)).all());
        return row === null ? null : UntrackedFoodRecord.parse(row);
      }),
    insertUntrackedFood: (row) =>
      run(() => {
        const made = db.insert(stockUntrackedFood).values(row).onConflictDoNothing().returning({ id: stockUntrackedFood.food_id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_untracked_food");
        }
      }),
    deleteUntrackedFood: (foodId) =>
      run(
        () =>
          db
            .delete(stockUntrackedFood)
            .where(eq(stockUntrackedFood.food_id, foodId))
            .returning({ id: stockUntrackedFood.food_id })
            .all().length > 0,
      ),

    insertEvent: (row) =>
      run(() => {
        const made = db
          .insert(stockEvent)
          .values({ ...row, data: JSON.stringify(row.data) })
          .onConflictDoNothing()
          .returning({ id: stockEvent.id })
          .all();
        if (made.length === 0) {
          throw new StorageConflict("stock_event");
        }
      }),
    getLastHandled: (source) =>
      run(() => {
        const row = first(db.select().from(stockSubscription).where(eq(stockSubscription.source_module, source)).all());
        return row === null ? null : EventId.parse(row.last_event_id);
      }),
    putLastHandled: (source, id) =>
      run(() => {
        db.insert(stockSubscription).values({ source_module: source, last_event_id: id }).onConflictDoUpdate({ target: stockSubscription.source_module, set: { last_event_id: id } }).run();
      }),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(stockEvent)
          .where(after === null ? undefined : gt(stockEvent.id, after))
          .orderBy(asc(stockEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    deleteEventsBefore: (cutoff) =>
      run(() => {
        // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
        const deleted = db.delete(stockEvent).where(lt(stockEvent.occurred_at, cutoff)).returning({ id: stockEvent.id }).all();
        return deleted.length;
      }),
  };

  return {
    transaction<Result>(work: (inside: StockTransaction) => Promise<Result>): Promise<Result> {
      return serialize(async () => {
        db.run(sql`BEGIN`);
        try {
          const result = await work(tx);
          db.run(sql`COMMIT`);
          return result;
        } catch (error) {
          db.run(sql`ROLLBACK`);
          throw error;
        }
      });
    },
  };
}
