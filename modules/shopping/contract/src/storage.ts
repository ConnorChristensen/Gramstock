// Shopping's storage port (ERD section 2): the reads and writes the module needs, in its own terms, and nothing
// about any database. An adapter implements it for one database and must pass the storage test suite
// (`storage-suite.ts`). Everything goes through `transaction`, so a call that writes several rows is all or nothing.
// Rules every adapter follows: an `insert` of a row that exists (same key) throws `StorageConflict`; an `update`
// of a missing row throws `StorageNotFound`; rows returned are copies, so changing one changes nothing stored;
// lists come back ordered by ID, which is creation order for UUIDv7.
import type { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EventId, ShoppingEntryId } from "@gramstock/shared/ids";
import type { EntryRecord } from "./records.ts";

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
export interface ShoppingTransaction {
  getEntry(id: ShoppingEntryId): Promise<EntryRecord | null>;
  /** Every entry, put away ones too. */
  listEntries(): Promise<EntryRecord[]>;
  insertEntry(row: EntryRecord): Promise<void>;
  updateEntry(row: EntryRecord): Promise<void>;
  /** Says whether there was one. */
  deleteEntry(id: ShoppingEntryId): Promise<boolean>;

  insertEvent(row: EventRecord): Promise<void>;
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`, and says how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface ShoppingStorage {
  transaction<Result>(work: (tx: ShoppingTransaction) => Promise<Result>): Promise<Result>;
}
