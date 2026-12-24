// The identity storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it a
// Drizzle database with a synchronous driver, already migrated and with foreign keys switched on.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`.
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like any
// other input (ERD section 11).
import { asc, eq, gt, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { HouseholdRecord, PersonRecord } from "@gramstock/identity-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/identity-contract/storage";
import type { IdentityStorage, IdentityTransaction } from "@gramstock/identity-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { identityEvent, identityHousehold, identityPerson } from "./schema.ts";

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

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): IdentityStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the identity SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const household = () => {
    const row = db.select().from(identityHousehold).get();
    return row === undefined ? null : HouseholdRecord.parse(row);
  };

  const tx: IdentityTransaction = {
    getHousehold: () => run(household),
    insertHousehold: (row) =>
      run(() => {
        // One household per instance (A6). Transactions run one at a time, so nothing comes in between.
        if (household() !== null) {
          throw new StorageConflict("identity_household");
        }
        db.insert(identityHousehold).values(row).run();
      }),
    updateHousehold: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(identityHousehold).set(changes).where(eq(identityHousehold.id, id)).returning({ id: identityHousehold.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("identity_household");
        }
      }),

    getPerson: (id) =>
      run(() => {
        const row = db.select().from(identityPerson).where(eq(identityPerson.id, id)).get();
        return row === undefined ? null : PersonRecord.parse(row);
      }),
    listPeople: () => run(() => db.select().from(identityPerson).orderBy(asc(identityPerson.id)).all().map((row) => PersonRecord.parse(row))),
    insertPerson: (row) =>
      run(() => {
        const made = db.insert(identityPerson).values(row).onConflictDoNothing().returning({ id: identityPerson.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("identity_person");
        }
      }),
    updatePerson: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(identityPerson).set(changes).where(eq(identityPerson.id, id)).returning({ id: identityPerson.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("identity_person");
        }
      }),

    insertEvent: (row) =>
      run(() => {
        const made = db
          .insert(identityEvent)
          .values({ ...row, data: JSON.stringify(row.data) })
          .onConflictDoNothing()
          .returning({ id: identityEvent.id })
          .all();
        if (made.length === 0) {
          throw new StorageConflict("identity_event");
        }
      }),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(identityEvent)
          .where(after === null ? undefined : gt(identityEvent.id, after))
          .orderBy(asc(identityEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
    deleteEventsBefore: (cutoff) => run(() => db.delete(identityEvent).where(lt(identityEvent.occurred_at, cutoff)).returning({ id: identityEvent.id }).all().length),
  };

  return {
    transaction<Result>(work: (inside: IdentityTransaction) => Promise<Result>): Promise<Result> {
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
