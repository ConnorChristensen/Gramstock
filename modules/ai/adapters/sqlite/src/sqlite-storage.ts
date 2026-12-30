// The ai storage port on SQLite, through Drizzle. The host gives it a migrated database with foreign keys on.
import { asc, eq, gt, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { SettingsRecord } from "@gramstock/ai-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/ai-contract/storage";
import type { AiStorage, AiTransaction } from "@gramstock/ai-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { aiEvent, aiHouseholdSettings } from "./schema.ts";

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

/** Runs a write that returns the rows it wrote; none means it was refused. */
function write(statement: () => unknown[], refused: () => Error): Promise<void> {
  return run(() => {
    if (statement().length === 0) {
      throw refused();
    }
  });
}

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): AiStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the ai SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const tx: AiTransaction = {
    getSettings: () =>
      run(() => {
        const row = db.select().from(aiHouseholdSettings).get();
        return row === undefined ? null : SettingsRecord.parse(row);
      }),
    insertSettings: (row) =>
      write(() => db.insert(aiHouseholdSettings).values({ id: 1, ...row }).onConflictDoNothing().returning().all(), () => new StorageConflict("ai_household_settings")),
    updateSettings: (row) => write(() => db.update(aiHouseholdSettings).set(row).where(eq(aiHouseholdSettings.id, 1)).returning().all(), () => new StorageNotFound("ai_household_settings")),

    insertEvent: (row) =>
      run(() => {
        const made = db
          .insert(aiEvent)
          .values({ ...row, data: JSON.stringify(row.data) })
          .onConflictDoNothing()
          .returning({ id: aiEvent.id })
          .all();
        if (made.length === 0) {
          throw new StorageConflict("ai_event");
        }
      }),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(aiEvent)
          .where(after === null ? undefined : gt(aiEvent.id, after))
          .orderBy(asc(aiEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
    deleteEventsBefore: (cutoff) => run(() => db.delete(aiEvent).where(lt(aiEvent.occurred_at, cutoff)).returning({ id: aiEvent.id }).all().length),
  };

  return {
    transaction<Result>(work: (inside: AiTransaction) => Promise<Result>): Promise<Result> {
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
