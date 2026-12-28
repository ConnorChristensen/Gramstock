// The planner storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it a
// Drizzle database with a synchronous driver, already migrated and with foreign keys switched on.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`.
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like any
// other input (ERD section 11).
import { and, asc, eq, gt, gte, inArray, lt, lte, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { DishRecord, EntryRecord, HouseholdSettingsRecord, PersonSettingsRecord, PortionRecord, SkipRecord, SlotRecord, SlotShareRecord } from "@gramstock/planner-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/planner-contract/storage";
import type { PlannerStorage, PlannerTransaction } from "@gramstock/planner-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { plannerDish, plannerEntry, plannerEvent, plannerHouseholdSettings, plannerPersonSettings, plannerPortion, plannerSkip, plannerSlot, plannerSlotShare } from "./schema.ts";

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

/** Runs a write that returns the rows it changed, and refuses one that changed none. */
function write(statement: () => readonly unknown[], failure: () => Error): Promise<void> {
  return run(statement).then((rows) => {
    if (rows.length === 0) {
      throw failure();
    }
  });
}

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): PlannerStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the planner SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const tx: PlannerTransaction = {
    getSettings: () =>
      run(() => {
        const row = db.select().from(plannerHouseholdSettings).get();
        return row === undefined ? null : HouseholdSettingsRecord.parse(row);
      }),
    insertSettings: (row) =>
      write(() => db.insert(plannerHouseholdSettings).values({ id: 1, ...row }).onConflictDoNothing().returning().all(), () => new StorageConflict("planner_household_settings")),
    updateSettings: (row) => write(() => db.update(plannerHouseholdSettings).set(row).where(eq(plannerHouseholdSettings.id, 1)).returning().all(), () => new StorageNotFound("planner_household_settings")),

    listSlots: () => run(() => db.select().from(plannerSlot).orderBy(asc(plannerSlot.id)).all().map((row) => SlotRecord.parse(row))),
    insertSlot: (row) => write(() => db.insert(plannerSlot).values(row).onConflictDoNothing().returning().all(), () => new StorageConflict("planner_slot")),
    updateSlot: (row) => write(() => db.update(plannerSlot).set(row).where(eq(plannerSlot.id, row.id)).returning().all(), () => new StorageNotFound("planner_slot")),

    listPersonSettings: () => run(() => db.select().from(plannerPersonSettings).orderBy(asc(plannerPersonSettings.person_id)).all().map((row) => PersonSettingsRecord.parse(row))),
    putPersonSettings: (row) => run(() => void db.insert(plannerPersonSettings).values(row).onConflictDoUpdate({ target: plannerPersonSettings.person_id, set: row }).run()),

    getEntry: (id) =>
      run(() => {
        const row = db.select().from(plannerEntry).where(eq(plannerEntry.id, id)).get();
        return row === undefined ? null : EntryRecord.parse(row);
      }),
    listEntries: (from, to) =>
      run(() =>
        db
          .select()
          .from(plannerEntry)
          .where(and(gte(plannerEntry.date, from), lte(plannerEntry.date, to)))
          .orderBy(asc(plannerEntry.id))
          .all()
          .map((row) => EntryRecord.parse(row)),
      ),
    listEntriesEating: (dishes) =>
      run(() => db.select().from(plannerEntry).where(inArray(plannerEntry.batch_dish_id, [...dishes])).orderBy(asc(plannerEntry.id)).all().map((row) => EntryRecord.parse(row))),
    insertEntry: (row) => write(() => db.insert(plannerEntry).values(row).onConflictDoNothing().returning().all(), () => new StorageConflict("planner_entry")),
    updateEntry: (row) => write(() => db.update(plannerEntry).set(row).where(eq(plannerEntry.id, row.id)).returning().all(), () => new StorageNotFound("planner_entry")),
    // Its dishes and portions go with it (ON DELETE CASCADE).
    deleteEntry: (id) => run(() => void db.delete(plannerEntry).where(eq(plannerEntry.id, id)).run()),

    getDish: (id) =>
      run(() => {
        const row = db.select().from(plannerDish).where(eq(plannerDish.id, id)).get();
        return row === undefined ? null : DishRecord.parse(row);
      }),
    listDishes: (entries) => run(() => db.select().from(plannerDish).where(inArray(plannerDish.entry_id, [...entries])).orderBy(asc(plannerDish.id)).all().map((row) => DishRecord.parse(row))),
    getDishByCook: (cook) =>
      run(() => {
        const row = db.select().from(plannerDish).where(eq(plannerDish.cook_id, cook)).get();
        return row === undefined ? null : DishRecord.parse(row);
      }),
    insertDish: (row) => write(() => db.insert(plannerDish).values(row).onConflictDoNothing().returning().all(), () => new StorageConflict("planner_dish")),
    updateDish: (row) => write(() => db.update(plannerDish).set(row).where(eq(plannerDish.id, row.id)).returning().all(), () => new StorageNotFound("planner_dish")),

    listPortions: (entries) =>
      run(() =>
        db
          .select()
          .from(plannerPortion)
          .where(inArray(plannerPortion.entry_id, [...entries]))
          .orderBy(asc(plannerPortion.entry_id), asc(plannerPortion.person_id))
          .all()
          .map((row) => PortionRecord.parse(row)),
      ),
    setPortions: (entry, rows) =>
      run(() => {
        db.delete(plannerPortion).where(eq(plannerPortion.entry_id, entry)).run();
        if (rows.length > 0) {
          db.insert(plannerPortion).values([...rows]).run();
        }
      }),

    listSlotShares: () =>
      run(() => db.select().from(plannerSlotShare).orderBy(asc(plannerSlotShare.person_id), asc(plannerSlotShare.slot_id)).all().map((row) => SlotShareRecord.parse(row))),
    setSlotShares: (person, rows) =>
      run(() => {
        db.delete(plannerSlotShare).where(eq(plannerSlotShare.person_id, person)).run();
        if (rows.length > 0) {
          db.insert(plannerSlotShare).values([...rows]).run();
        }
      }),

    listSkips: (from, to) =>
      run(() =>
        db
          .select()
          .from(plannerSkip)
          .where(and(gte(plannerSkip.date, from), lte(plannerSkip.date, to)))
          .orderBy(asc(plannerSkip.date), asc(plannerSkip.slot_id), asc(plannerSkip.person_id))
          .all()
          .map((row) => SkipRecord.parse(row)),
      ),
    insertSkip: (row) => write(() => db.insert(plannerSkip).values(row).onConflictDoNothing().returning().all(), () => new StorageConflict("planner_skip")),
    deleteSkip: (date, slot, person) =>
      run(() => void db.delete(plannerSkip).where(and(eq(plannerSkip.date, date), eq(plannerSkip.slot_id, slot), eq(plannerSkip.person_id, person))).run()),

    insertEvent: (row) =>
      write(
        () =>
          db
            .insert(plannerEvent)
            .values({ ...row, data: JSON.stringify(row.data) })
            .onConflictDoNothing()
            .returning()
            .all(),
        () => new StorageConflict("planner_event"),
      ),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(plannerEvent)
          .where(after === null ? undefined : gt(plannerEvent.id, after))
          .orderBy(asc(plannerEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
    deleteEventsBefore: (cutoff) => run(() => db.delete(plannerEvent).where(lt(plannerEvent.occurred_at, cutoff)).returning().all().length),
  };

  return {
    transaction<Result>(work: (inside: PlannerTransaction) => Promise<Result>): Promise<Result> {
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
