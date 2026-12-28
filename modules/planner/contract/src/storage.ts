// The planner's storage port (ERD section 2): the reads and writes the module needs, in its own terms, and nothing
// about any database. An adapter implements it for one database and must pass the storage test suite
// (`storage-suite.ts`). Everything goes through `transaction`, so a call that writes several rows is all or nothing.
// Rules every adapter follows: an `insert` of a row that exists (same key) throws `StorageConflict`; an `update`
// of a missing row throws `StorageNotFound`; rows returned are copies, so changing one changes nothing stored;
// lists come back ordered by ID, portions by entry then person, shares by person then slot, and skips by date, slot
// and person.
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { CookId, EventId, MealSlotId, PersonId, PlanDishId, PlanEntryId } from "@gramstock/shared/ids";
import type { DishRecord, EntryRecord, HouseholdSettingsRecord, PersonSettingsRecord, PortionRecord, SkipRecord, SlotRecord, SlotShareRecord } from "./records.ts";

/** An insert would duplicate a key, or make a second settings row. */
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
export interface PlannerTransaction {
  /** The instance's one row, or null before the planner is set up. */
  getSettings(): Promise<HouseholdSettingsRecord | null>;
  insertSettings(row: HouseholdSettingsRecord): Promise<void>;
  updateSettings(row: HouseholdSettingsRecord): Promise<void>;

  /** Removed slots too. */
  listSlots(): Promise<SlotRecord[]>;
  insertSlot(row: SlotRecord): Promise<void>;
  updateSlot(row: SlotRecord): Promise<void>;

  listPersonSettings(): Promise<PersonSettingsRecord[]>;
  /** Inserts or replaces the person's row. */
  putPersonSettings(row: PersonSettingsRecord): Promise<void>;

  getEntry(id: PlanEntryId): Promise<EntryRecord | null>;
  /** The entries dated from `from` to `to`, both included. */
  listEntries(from: LocalDate, to: LocalDate): Promise<EntryRecord[]>;
  /** The entries eating from any of these dishes. */
  listEntriesEating(dishes: readonly PlanDishId[]): Promise<EntryRecord[]>;
  insertEntry(row: EntryRecord): Promise<void>;
  updateEntry(row: EntryRecord): Promise<void>;
  /** Deletes the entry with its dishes and portions. One that isn't there is no error. */
  deleteEntry(id: PlanEntryId): Promise<void>;

  getDish(id: PlanDishId): Promise<DishRecord | null>;
  listDishes(entries: readonly PlanEntryId[]): Promise<DishRecord[]>;
  /** The dish cooked as this cook, or null. */
  getDishByCook(cook: CookId): Promise<DishRecord | null>;
  insertDish(row: DishRecord): Promise<void>;
  updateDish(row: DishRecord): Promise<void>;

  listPortions(entries: readonly PlanEntryId[]): Promise<PortionRecord[]>;
  /** Replaces the entry's portions with these. */
  setPortions(entry: PlanEntryId, rows: readonly PortionRecord[]): Promise<void>;

  /** Everyone's. */
  listSlotShares(): Promise<SlotShareRecord[]>;
  /** Replaces the person's shares with these. */
  setSlotShares(person: PersonId, rows: readonly SlotShareRecord[]): Promise<void>;

  /** The skips dated from `from` to `to`, both included. */
  listSkips(from: LocalDate, to: LocalDate): Promise<SkipRecord[]>;
  insertSkip(row: SkipRecord): Promise<void>;
  /** One that isn't there is no error. */
  deleteSkip(date: LocalDate, slot: MealSlotId, person: PersonId): Promise<void>;

  insertEvent(row: EventRecord): Promise<void>;
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`, and says how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface PlannerStorage {
  transaction<Result>(work: (tx: PlannerTransaction) => Promise<Result>): Promise<Result>;
}

