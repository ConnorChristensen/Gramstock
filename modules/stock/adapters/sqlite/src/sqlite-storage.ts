// Stock's storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it
// a Drizzle database (`drizzle-orm/bun-sqlite` on Bun, `drizzle-orm/better-sqlite3` on Node.js), already
// migrated with the migrations in `drizzle/` and with foreign keys switched on, so the same code runs
// wherever Drizzle's synchronous SQLite drivers do.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`
// (the work awaits between statements, so without it two transactions on one connection would interleave).
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like
// any other input (ERD section 11). Lists come back ordered by ID, which is creation order for UUIDv7.
import { and, asc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import {
  FoodShelfLifeRecord,
  HouseholdSettingsRecord,
  MovementRecord,
  PackageRecord,
  UntrackedFoodRecord,
} from "@gramstock/stock-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/stock-contract/storage";
import type { StockStorage, StockTransaction } from "@gramstock/stock-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { stockEvent, stockFoodShelfLife, stockHouseholdSettings, stockMovement, stockPackage, stockUntrackedFood } from "./schema.ts";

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
function run<Result>(work: () => Result): Promise<Result> {
  return Promise.resolve().then(work);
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
    getPackage: (household, id) =>
      run(() => {
        const row = first(db.select().from(stockPackage).where(and(eq(stockPackage.household_id, household), eq(stockPackage.id, id))).all());
        return row === null ? null : PackageRecord.parse(row);
      }),
    listPackages: (household, query) =>
      run(() => {
        if (query.productIds !== null && query.productIds.length === 0) {
          return [];
        }
        return db
          .select()
          .from(stockPackage)
          .where(
            and(
              eq(stockPackage.household_id, household),
              query.productIds === null ? undefined : inArray(stockPackage.product_id, [...query.productIds]),
              query.liveOnly ? isNull(stockPackage.removed_at) : undefined,
            ),
          )
          .orderBy(asc(stockPackage.id))
          .all()
          .map((row) => PackageRecord.parse(row));
      }),
    insertPackage: (row) =>
      run(() => {
        const made = db.insert(stockPackage).values(row).onConflictDoNothing().returning({ id: stockPackage.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_package");
        }
      }),
    updatePackage: (row) =>
      run(() => {
        const { household_id: household, id, ...changes } = row;
        const made = db.update(stockPackage).set(changes).where(and(eq(stockPackage.household_id, household), eq(stockPackage.id, id))).returning({ id: stockPackage.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("stock_package");
        }
      }),

    getMovement: (household, id) =>
      run(() => {
        const row = first(db.select().from(stockMovement).where(and(eq(stockMovement.household_id, household), eq(stockMovement.id, id))).all());
        return row === null ? null : MovementRecord.parse(row);
      }),
    listMovements: (household, packageId) =>
      run(() =>
        db
          .select()
          .from(stockMovement)
          .where(and(eq(stockMovement.household_id, household), eq(stockMovement.package_id, packageId)))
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

    getFoodShelfLife: (household, foodId) =>
      run(() => {
        const row = first(db.select().from(stockFoodShelfLife).where(and(eq(stockFoodShelfLife.household_id, household), eq(stockFoodShelfLife.food_id, foodId))).all());
        return row === null ? null : FoodShelfLifeRecord.parse(row);
      }),
    listFoodShelfLives: (household, foodIds) =>
      run(() => {
        if (foodIds.length === 0) {
          return [];
        }
        return db
          .select()
          .from(stockFoodShelfLife)
          .where(and(eq(stockFoodShelfLife.household_id, household), inArray(stockFoodShelfLife.food_id, [...foodIds])))
          .all()
          .map((row) => FoodShelfLifeRecord.parse(row));
      }),
    putFoodShelfLife: (row) =>
      run(() => {
        const { household_id: _household, food_id: _food, ...changes } = row;
        db.insert(stockFoodShelfLife)
          .values(row)
          .onConflictDoUpdate({ target: [stockFoodShelfLife.household_id, stockFoodShelfLife.food_id], set: changes })
          .run();
      }),
    deleteFoodShelfLife: (household, foodId) =>
      run(
        () =>
          db
            .delete(stockFoodShelfLife)
            .where(and(eq(stockFoodShelfLife.household_id, household), eq(stockFoodShelfLife.food_id, foodId)))
            .returning({ id: stockFoodShelfLife.food_id })
            .all().length > 0,
      ),

    getHouseholdSettings: (household) =>
      run(() => {
        const row = first(db.select().from(stockHouseholdSettings).where(eq(stockHouseholdSettings.household_id, household)).all());
        return row === null ? null : HouseholdSettingsRecord.parse(row);
      }),
    putHouseholdSettings: (row) =>
      run(() => {
        const { household_id: _household, ...changes } = row;
        db.insert(stockHouseholdSettings).values(row).onConflictDoUpdate({ target: stockHouseholdSettings.household_id, set: changes }).run();
      }),

    getUntrackedFood: (household, foodId) =>
      run(() => {
        const row = first(db.select().from(stockUntrackedFood).where(and(eq(stockUntrackedFood.household_id, household), eq(stockUntrackedFood.food_id, foodId))).all());
        return row === null ? null : UntrackedFoodRecord.parse(row);
      }),
    insertUntrackedFood: (row) =>
      run(() => {
        const made = db.insert(stockUntrackedFood).values(row).onConflictDoNothing().returning({ id: stockUntrackedFood.food_id }).all();
        if (made.length === 0) {
          throw new StorageConflict("stock_untracked_food");
        }
      }),
    deleteUntrackedFood: (household, foodId) =>
      run(
        () =>
          db
            .delete(stockUntrackedFood)
            .where(and(eq(stockUntrackedFood.household_id, household), eq(stockUntrackedFood.food_id, foodId)))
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
    listEvents: (household, after, limit) =>
      run(() =>
        db
          .select()
          .from(stockEvent)
          .where(and(eq(stockEvent.household_id, household), after === null ? undefined : gt(stockEvent.id, after)))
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
