// The nutrition storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it a
// Drizzle database with a synchronous driver, already migrated and with foreign keys switched on.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`.
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like any
// other input (ERD section 11).
import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { CookGroupRecord, CookRecord, CookValueRecord, FoodRecord, FoodValueRecord, GroupTagRecord, NutritionHouseholdRecord, PersonSettingsRecord, SnapshotDayRecord, SnapshotDishRecord, SnapshotEatenRecord, SnapshotGroupRecord, SnapshotPersonRecord, SnapshotValueRecord, TargetRecord } from "@gramstock/nutrition-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/nutrition-contract/storage";
import type { NutritionStorage, NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { nutritionCook, nutritionCookGroup, nutritionCookValue, nutritionEvent, nutritionFood, nutritionFoodGroupTag, nutritionFoodValue, nutritionHouseholdSettings, nutritionPersonSettings, nutritionSnapshotDay, nutritionSnapshotDish, nutritionSnapshotEaten, nutritionSnapshotGroup, nutritionSnapshotPerson, nutritionSnapshotValue, nutritionTarget } from "./schema.ts";

/** A Drizzle SQLite database with a synchronous driver (`bun:sqlite`, better-sqlite3). */
export type SqliteDatabase = SQLiteAsyncDatabase<"sync", unknown>;

export interface SqliteStorageOptions {
  /** Makes transactions wait for each other. Give every adapter that shares this connection the same one. */
  readonly serialize?: Serializer;
}

/** The columns of a cook, and of a saved day's dish, that hold JSON. */
const BasisRow = z.object({ generic: z.string(), spreads: z.string(), assumed_density: z.string(), excluded_to_taste: z.string(), missing: z.string(), group_missing: z.string(), guessed: z.string() }).loose();

const fromJson = (text: string): unknown => JSON.parse(text);

function basisOf(stored: unknown) {
  const row = BasisRow.parse(stored);
  return {
    ...row,
    generic: fromJson(row.generic),
    spreads: fromJson(row.spreads),
    assumed_density: fromJson(row.assumed_density),
    excluded_to_taste: fromJson(row.excluded_to_taste),
    missing: fromJson(row.missing),
    group_missing: fromJson(row.group_missing),
    guessed: fromJson(row.guessed),
  };
}

const cookOf = (stored: unknown): CookRecord => CookRecord.parse(basisOf(stored));

function dishOf(stored: unknown): SnapshotDishRecord {
  const row = basisOf(stored);
  return SnapshotDishRecord.parse({ ...row, names: fromJson(z.object({ names: z.string() }).loose().parse(row).names) });
}

function basisColumns(row: Pick<CookRecord, "generic" | "spreads" | "assumed_density" | "excluded_to_taste" | "missing" | "group_missing" | "guessed">) {
  return {
    generic: JSON.stringify(row.generic),
    spreads: JSON.stringify(row.spreads),
    assumed_density: JSON.stringify(row.assumed_density),
    excluded_to_taste: JSON.stringify(row.excluded_to_taste),
    missing: JSON.stringify(row.missing),
    group_missing: JSON.stringify(row.group_missing),
    guessed: JSON.stringify(row.guessed),
  };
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

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): NutritionStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the nutrition SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const tx: NutritionTransaction = {
    getFood: (id) =>
      run(() => {
        const row = db.select().from(nutritionFood).where(eq(nutritionFood.food_id, id)).get();
        return row === undefined ? null : FoodRecord.parse(row);
      }),
    insertFood: (row) => write(() => db.insert(nutritionFood).values(row).onConflictDoNothing().returning().all(), () => new StorageConflict("nutrition_food")),
    updateFood: (row) => write(() => db.update(nutritionFood).set(row).where(eq(nutritionFood.food_id, row.food_id)).returning().all(), () => new StorageNotFound("nutrition_food")),
    listValues: (food) =>
      run(() => db.select().from(nutritionFoodValue).where(eq(nutritionFoodValue.food_id, food)).orderBy(asc(nutritionFoodValue.nutrient_code)).all().map((row) => FoodValueRecord.parse(row))),
    setValues: (food, rows) =>
      run(() => {
        db.delete(nutritionFoodValue).where(eq(nutritionFoodValue.food_id, food)).run();
        if (rows.length > 0) {
          db.insert(nutritionFoodValue).values([...rows]).run();
        }
      }),

    getCook: (id) =>
      run(() => {
        const row = db.select().from(nutritionCook).where(eq(nutritionCook.cook_id, id)).get();
        return row === undefined ? null : cookOf(row);
      }),
    insertCook: (row) =>
      write(
        () =>
          db
            .insert(nutritionCook)
            .values({ ...row, ...basisColumns(row) })
            .onConflictDoNothing()
            .returning()
            .all(),
        () => new StorageConflict("nutrition_cook"),
      ),
    listCookValues: (cook) =>
      run(() => db.select().from(nutritionCookValue).where(eq(nutritionCookValue.cook_id, cook)).orderBy(asc(nutritionCookValue.nutrient_code)).all().map((row) => CookValueRecord.parse(row))),
    insertCookValues: (rows) =>
      run(() => {
        if (rows.length > 0) {
          db.insert(nutritionCookValue).values([...rows]).run();
        }
      }),
    listCookGroups: (cook) =>
      run(() => db.select().from(nutritionCookGroup).where(eq(nutritionCookGroup.cook_id, cook)).orderBy(asc(nutritionCookGroup.food_group_id)).all().map((row) => CookGroupRecord.parse(row))),
    insertCookGroups: (rows) =>
      run(() => {
        if (rows.length > 0) {
          db.insert(nutritionCookGroup).values([...rows]).run();
        }
      }),
    deleteCook: (id) =>
      run(() => {
        db.delete(nutritionCookValue).where(eq(nutritionCookValue.cook_id, id)).run();
        db.delete(nutritionCookGroup).where(eq(nutritionCookGroup.cook_id, id)).run();
        return db.delete(nutritionCook).where(eq(nutritionCook.cook_id, id)).returning().all().length > 0;
      }),

    listCooks: () => run(() => db.select({ cook_id: nutritionCook.cook_id }).from(nutritionCook).orderBy(asc(nutritionCook.cook_id)).all().map((row) => CookRecord.shape.cook_id.parse(row.cook_id))),

    getHouseholdSettings: () =>
      run(() => {
        const row = db.select().from(nutritionHouseholdSettings).get();
        return row === undefined ? null : NutritionHouseholdRecord.parse(row);
      }),
    insertHouseholdSettings: (row) =>
      write(() => db.insert(nutritionHouseholdSettings).values({ id: 1, ...row }).onConflictDoNothing().returning().all(), () => new StorageConflict("nutrition_household_settings")),

    getSnapshotDay: (date) =>
      run(() => {
        const row = db.select().from(nutritionSnapshotDay).where(eq(nutritionSnapshotDay.date, date)).get();
        return row === undefined ? null : SnapshotDayRecord.parse(row);
      }),
    lastSnapshotDay: () =>
      run(() => {
        const row = db.select().from(nutritionSnapshotDay).orderBy(desc(nutritionSnapshotDay.date)).limit(1).get();
        return row === undefined ? null : SnapshotDayRecord.parse(row);
      }),
    insertSnapshotDay: (row) => write(() => db.insert(nutritionSnapshotDay).values(row).onConflictDoNothing().returning().all(), () => new StorageConflict("nutrition_snapshot_day")),
    listSnapshotPeople: (date) =>
      run(() =>
        db.select().from(nutritionSnapshotPerson).where(eq(nutritionSnapshotPerson.date, date)).orderBy(asc(nutritionSnapshotPerson.person_id)).all().map((row) => SnapshotPersonRecord.parse(row)),
      ),
    putSnapshotPerson: (row) =>
      run(() => void db.insert(nutritionSnapshotPerson).values(row).onConflictDoUpdate({ target: [nutritionSnapshotPerson.date, nutritionSnapshotPerson.person_id], set: row }).run()),
    listSnapshotDishes: (date) => run(() => db.select().from(nutritionSnapshotDish).where(eq(nutritionSnapshotDish.date, date)).orderBy(asc(nutritionSnapshotDish.id)).all().map(dishOf)),
    insertSnapshotDish: (row) =>
      write(
        () =>
          db
            .insert(nutritionSnapshotDish)
            .values({ ...row, ...basisColumns(row), names: JSON.stringify(row.names) })
            .onConflictDoNothing()
            .returning()
            .all(),
        () => new StorageConflict("nutrition_snapshot_dish"),
      ),
    deleteSnapshotDish: (dish) =>
      run(() => {
        db.delete(nutritionSnapshotValue).where(eq(nutritionSnapshotValue.dish_id, dish)).run();
        db.delete(nutritionSnapshotGroup).where(eq(nutritionSnapshotGroup.dish_id, dish)).run();
        db.delete(nutritionSnapshotEaten).where(eq(nutritionSnapshotEaten.dish_id, dish)).run();
        db.delete(nutritionSnapshotDish).where(eq(nutritionSnapshotDish.id, dish)).run();
      }),
    listSnapshotValues: (dish) =>
      run(() =>
        db.select().from(nutritionSnapshotValue).where(eq(nutritionSnapshotValue.dish_id, dish)).orderBy(asc(nutritionSnapshotValue.nutrient_code)).all().map((row) => SnapshotValueRecord.parse(row)),
      ),
    insertSnapshotValues: (rows) =>
      run(() => {
        if (rows.length > 0) {
          db.insert(nutritionSnapshotValue).values([...rows]).run();
        }
      }),
    listSnapshotGroups: (dish) =>
      run(() =>
        db.select().from(nutritionSnapshotGroup).where(eq(nutritionSnapshotGroup.dish_id, dish)).orderBy(asc(nutritionSnapshotGroup.food_group_id)).all().map((row) => SnapshotGroupRecord.parse(row)),
      ),
    insertSnapshotGroups: (rows) =>
      run(() => {
        if (rows.length > 0) {
          db.insert(nutritionSnapshotGroup).values([...rows]).run();
        }
      }),
    listSnapshotEaten: (dish) =>
      run(() =>
        db.select().from(nutritionSnapshotEaten).where(eq(nutritionSnapshotEaten.dish_id, dish)).orderBy(asc(nutritionSnapshotEaten.person_id)).all().map((row) => SnapshotEatenRecord.parse(row)),
      ),
    setSnapshotEaten: (dish, rows) =>
      run(() => {
        db.delete(nutritionSnapshotEaten).where(eq(nutritionSnapshotEaten.dish_id, dish)).run();
        if (rows.length > 0) {
          db.insert(nutritionSnapshotEaten).values([...rows]).run();
        }
      }),

    getPersonSettings: (person) =>
      run(() => {
        const row = db.select().from(nutritionPersonSettings).where(eq(nutritionPersonSettings.person_id, person)).get();
        return row === undefined ? null : PersonSettingsRecord.parse(row);
      }),
    listPersonSettings: () => run(() => db.select().from(nutritionPersonSettings).orderBy(asc(nutritionPersonSettings.person_id)).all().map((row) => PersonSettingsRecord.parse(row))),
    putPersonSettings: (row) => run(() => void db.insert(nutritionPersonSettings).values(row).onConflictDoUpdate({ target: nutritionPersonSettings.person_id, set: row }).run()),

    listTargets: (person) =>
      run(() =>
        db
          .select()
          .from(nutritionTarget)
          .where(eq(nutritionTarget.person_id, person))
          .orderBy(sql`coalesce(${nutritionTarget.nutrient_code}, ${nutritionTarget.food_group_code})`, asc(nutritionTarget.kind), asc(nutritionTarget.valid_from))
          .all()
          .map((row) => TargetRecord.parse(row)),
      ),
    // Two partial indexes make the key, which an upsert can't name, so the row is replaced.
    putTarget: (row) =>
      run(() => {
        const subject = row.nutrient_code === null ? eq(nutritionTarget.food_group_code, row.food_group_code ?? "fruit_veg") : eq(nutritionTarget.nutrient_code, row.nutrient_code);
        db.delete(nutritionTarget)
          .where(and(eq(nutritionTarget.person_id, row.person_id), subject, eq(nutritionTarget.kind, row.kind), eq(nutritionTarget.valid_from, row.valid_from)))
          .run();
        db.insert(nutritionTarget).values(row).run();
      }),

    getGroupTag: (food, group) =>
      run(() => {
        const row = db.select().from(nutritionFoodGroupTag).where(and(eq(nutritionFoodGroupTag.food_id, food), eq(nutritionFoodGroupTag.food_group_code, group))).get();
        return row === undefined ? null : GroupTagRecord.parse(row);
      }),
    listGroupTags: () =>
      run(() => db.select().from(nutritionFoodGroupTag).orderBy(asc(nutritionFoodGroupTag.food_id), asc(nutritionFoodGroupTag.food_group_code)).all().map((row) => GroupTagRecord.parse(row))),
    putGroupTag: (row) =>
      run(() => void db.insert(nutritionFoodGroupTag).values(row).onConflictDoUpdate({ target: [nutritionFoodGroupTag.food_id, nutritionFoodGroupTag.food_group_code], set: row }).run()),
    deleteGroupTag: (food, group) =>
      run(() => db.delete(nutritionFoodGroupTag).where(and(eq(nutritionFoodGroupTag.food_id, food), eq(nutritionFoodGroupTag.food_group_code, group))).returning().all().length > 0),

    insertEvent: (row) =>
      write(
        () =>
          db
            .insert(nutritionEvent)
            .values({ ...row, data: JSON.stringify(row.data) })
            .onConflictDoNothing()
            .returning()
            .all(),
        () => new StorageConflict("nutrition_event"),
      ),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(nutritionEvent)
          .where(after === null ? undefined : gt(nutritionEvent.id, after))
          .orderBy(asc(nutritionEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
    deleteEventsBefore: (cutoff) => run(() => db.delete(nutritionEvent).where(lt(nutritionEvent.occurred_at, cutoff)).returning().all().length),
  };

  return {
    transaction<Result>(work: (inside: NutritionTransaction) => Promise<Result>): Promise<Result> {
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
