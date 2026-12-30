// The shopping storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it a
// Drizzle database with a synchronous driver, already migrated and with foreign keys switched on.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`.
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like any
// other input (ERD section 11).
import { asc, eq, gt, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { EntryRecord } from "@gramstock/shopping-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/shopping-contract/storage";
import type { ShoppingStorage, ShoppingTransaction } from "@gramstock/shopping-contract/storage";
import { shoppingEntry, shoppingEvent } from "./schema.ts";

/** A Drizzle SQLite database with a synchronous driver (`bun:sqlite`, better-sqlite3). */
export type SqliteDatabase = SQLiteAsyncDatabase<"sync", unknown>;

export interface SqliteStorageOptions {
  /** Makes transactions wait for each other. Give every adapter that shares this connection the same one. */
  readonly serialize?: Serializer;
}

const ForeignKeysPragma = z.array(z.object({ foreign_keys: z.number() }));

/** Runs a synchronous database call so that a failure arrives as a rejection, as the port promises. */
function run<Result>(work: () => Result): Promise<Result> {
  return Promise.resolve().then(work);
}

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): ShoppingStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the shopping SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const tx: ShoppingTransaction = {
    getEntry: (id) =>
      run(() => {
        const row = db.select().from(shoppingEntry).where(eq(shoppingEntry.id, id)).get();
        return row === undefined ? null : EntryRecord.parse(row);
      }),
    listEntries: () => run(() => db.select().from(shoppingEntry).orderBy(asc(shoppingEntry.id)).all().map((row) => EntryRecord.parse(row))),
    insertEntry: (row) =>
      run(() => {
        const made = db.insert(shoppingEntry).values(row).onConflictDoNothing().returning({ id: shoppingEntry.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("shopping_entry");
        }
      }),
    updateEntry: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(shoppingEntry).set(changes).where(eq(shoppingEntry.id, id)).returning({ id: shoppingEntry.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("shopping_entry");
        }
      }),
    deleteEntry: (id) => run(() => db.delete(shoppingEntry).where(eq(shoppingEntry.id, id)).returning({ id: shoppingEntry.id }).all().length > 0),

    insertEvent: (row) =>
      run(() => {
        const made = db
          .insert(shoppingEvent)
          .values({ ...row, data: JSON.stringify(row.data) })
          .onConflictDoNothing()
          .returning({ id: shoppingEvent.id })
          .all();
        if (made.length === 0) {
          throw new StorageConflict("shopping_event");
        }
      }),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(shoppingEvent)
          .where(after === null ? undefined : gt(shoppingEvent.id, after))
          .orderBy(asc(shoppingEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
    deleteEventsBefore: (cutoff) => run(() => db.delete(shoppingEvent).where(lt(shoppingEvent.occurred_at, cutoff)).returning({ id: shoppingEvent.id }).all().length),
  };

  return {
    transaction<Result>(work: (inside: ShoppingTransaction) => Promise<Result>): Promise<Result> {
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
