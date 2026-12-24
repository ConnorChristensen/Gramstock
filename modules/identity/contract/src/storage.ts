// Identity's storage port (ERD section 2): the reads and writes the module needs, in its own terms, and nothing
// about any database. An adapter implements it for one database and must pass the storage test suite
// (`storage-suite.ts`). Everything goes through `transaction`, so a call that writes several rows is all or nothing.
// Rules every adapter follows: an `insert` of a row that exists (same key) throws `StorageConflict`; an `update`
// of a missing row throws `StorageNotFound`; rows returned are copies, so changing one changes nothing stored;
// lists come back ordered by ID, which is creation order for UUIDv7.
import type { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EventId, PersonId } from "@gramstock/shared/ids";
import type { HouseholdRecord, PersonRecord } from "./records.ts";

/** An insert would duplicate a key, or make a second household. */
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
export interface IdentityTransaction {
  /** The instance's one household (A6), or null before it is set up. */
  getHousehold(): Promise<HouseholdRecord | null>;
  insertHousehold(row: HouseholdRecord): Promise<void>;
  updateHousehold(row: HouseholdRecord): Promise<void>;

  getPerson(id: PersonId): Promise<PersonRecord | null>;
  /** Everyone, removed people too. */
  listPeople(): Promise<PersonRecord[]>;
  insertPerson(row: PersonRecord): Promise<void>;
  updatePerson(row: PersonRecord): Promise<void>;

  insertEvent(row: EventRecord): Promise<void>;
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`, and says how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface IdentityStorage {
  transaction<Result>(work: (tx: IdentityTransaction) => Promise<Result>): Promise<Result>;
}
