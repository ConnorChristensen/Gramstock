// The ai storage port (ERD section 2). Everything goes through `transaction`. An `insert` of a row that exists throws
// `StorageConflict`, an `update` of a missing one `StorageNotFound`; rows returned are copies; events come by ID.
import type { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EventId } from "@gramstock/shared/ids";
import type { SettingsRecord } from "./records.ts";

export class StorageConflict extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`conflict in ${table}`);
    this.table = table;
    this.name = "StorageConflict";
  }
}

export class StorageNotFound extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`not found in ${table}`);
    this.table = table;
    this.name = "StorageNotFound";
  }
}

export interface AiTransaction {
  getSettings(): Promise<SettingsRecord | null>;
  insertSettings(row: SettingsRecord): Promise<void>;
  updateSettings(row: SettingsRecord): Promise<void>;

  insertEvent(row: EventRecord): Promise<void>;
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`, and says how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface AiStorage {
  transaction<Result>(work: (tx: AiTransaction) => Promise<Result>): Promise<Result>;
}
