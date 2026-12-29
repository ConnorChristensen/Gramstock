// Nutrition's storage port (ERD section 2): the reads and writes the module needs, in its own terms, and nothing about
// any database. An adapter implements it for one database and must pass the storage test suite (`storage-suite.ts`).
// Everything goes through `transaction`, so a call that writes several rows is all or nothing. Rules every adapter
// follows: an `insert` of a row that exists (same key) throws `StorageConflict`; an `update` of a missing row throws
// `StorageNotFound`; rows returned are copies, so changing one changes nothing stored; lists come back ordered by
// their key (values by nutrient code, a day's people and a dish's eaters by person, a day's dishes by ID).
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { CookId, EventId, FoodId, PersonId, SnapshotDishId } from "@gramstock/shared/ids";
import type { FoodGroupCode } from "./limits.ts";
import type { CookGroupRecord, CookRecord, CookValueRecord, FoodRecord, FoodValueRecord, GroupTagRecord, NutritionHouseholdRecord, PersonSettingsRecord, SnapshotDayRecord, SnapshotDishRecord, SnapshotEatenRecord, SnapshotGroupRecord, SnapshotPersonRecord, SnapshotValueRecord, TargetRecord } from "./records.ts";

/** An insert would duplicate a key. */
export class StorageConflict extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`conflict in ${table}`);
    this.table = table;
    this.name = "StorageConflict";
  }
}

/** An update named a row that doesn't exist. */
export class StorageNotFound extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`not found in ${table}`);
    this.table = table;
    this.name = "StorageNotFound";
  }
}

/** The operations inside one transaction. */
export interface NutritionTransaction {
  getFood(id: FoodId): Promise<FoodRecord | null>;
  insertFood(row: FoodRecord): Promise<void>;
  updateFood(row: FoodRecord): Promise<void>;
  /** The values of a food that has its row. */
  listValues(food: FoodId): Promise<FoodValueRecord[]>;
  /** Replaces the food's values with these. */
  setValues(food: FoodId, rows: readonly FoodValueRecord[]): Promise<void>;

  getCook(id: CookId): Promise<CookRecord | null>;
  insertCook(row: CookRecord): Promise<void>;
  /** The values of a cook that has its row. */
  listCookValues(cook: CookId): Promise<CookValueRecord[]>;
  /** Adds values to a cook that has its row and none yet. */
  insertCookValues(rows: readonly CookValueRecord[]): Promise<void>;
  /** The food groups of a cook that has its row. */
  listCookGroups(cook: CookId): Promise<CookGroupRecord[]>;
  /** Adds food groups to a cook that has its row and none yet. */
  insertCookGroups(rows: readonly CookGroupRecord[]): Promise<void>;
  /** Deletes the cook's row with its values and food groups, and says whether there was one. */
  deleteCook(id: CookId): Promise<boolean>;
  /** The cooks that have a row. */
  listCooks(): Promise<CookId[]>;

  /** The instance's one row, or null before saving past days began. */
  getHouseholdSettings(): Promise<NutritionHouseholdRecord | null>;
  insertHouseholdSettings(row: NutritionHouseholdRecord): Promise<void>;

  getSnapshotDay(date: LocalDate): Promise<SnapshotDayRecord | null>;
  /** The latest day saved, or null. */
  lastSnapshotDay(): Promise<SnapshotDayRecord | null>;
  insertSnapshotDay(row: SnapshotDayRecord): Promise<void>;
  listSnapshotPeople(date: LocalDate): Promise<SnapshotPersonRecord[]>;
  /** Inserts or replaces the person's row of that day. */
  putSnapshotPerson(row: SnapshotPersonRecord): Promise<void>;
  listSnapshotDishes(date: LocalDate): Promise<SnapshotDishRecord[]>;
  /** One per meal: a second of the same entry is a conflict. */
  insertSnapshotDish(row: SnapshotDishRecord): Promise<void>;
  /** F10a: takes a dish off a saved day, with its values, groups and who ate it. One that isn't there is no error. */
  deleteSnapshotDish(dish: SnapshotDishId): Promise<void>;
  listSnapshotValues(dish: SnapshotDishId): Promise<SnapshotValueRecord[]>;
  /** Adds values to a dish that has its row and none yet. */
  insertSnapshotValues(rows: readonly SnapshotValueRecord[]): Promise<void>;
  listSnapshotGroups(dish: SnapshotDishId): Promise<SnapshotGroupRecord[]>;
  /** Adds food groups to a dish that has its row and none yet. */
  insertSnapshotGroups(rows: readonly SnapshotGroupRecord[]): Promise<void>;
  listSnapshotEaten(dish: SnapshotDishId): Promise<SnapshotEatenRecord[]>;
  /** Replaces who ate the dish. */
  setSnapshotEaten(dish: SnapshotDishId, rows: readonly SnapshotEatenRecord[]): Promise<void>;

  getPersonSettings(person: PersonId): Promise<PersonSettingsRecord | null>;
  listPersonSettings(): Promise<PersonSettingsRecord[]>;
  /** Inserts or replaces the person's row. */
  putPersonSettings(row: PersonSettingsRecord): Promise<void>;

  /** Every row of the person's targets, ordered by nutrient or food group, kind and first day. */
  listTargets(person: PersonId): Promise<TargetRecord[]>;
  /** Inserts the row, or replaces the one with its person, nutrient or food group, kind and first day. */
  putTarget(row: TargetRecord): Promise<void>;

  getGroupTag(food: FoodId, group: FoodGroupCode): Promise<GroupTagRecord | null>;
  /** Every answer, ordered by food and group. */
  listGroupTags(): Promise<GroupTagRecord[]>;
  /** Inserts or replaces the food's answer for the group. */
  putGroupTag(row: GroupTagRecord): Promise<void>;
  /** Says whether there was one. */
  deleteGroupTag(food: FoodId, group: FoodGroupCode): Promise<boolean>;

  insertEvent(row: EventRecord): Promise<void>;
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`, and says how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface NutritionStorage {
  transaction<Result>(work: (tx: NutritionTransaction) => Promise<Result>): Promise<Result>;
}
