// Identity's storage port (ERD section 2): the reads and writes the module needs, in its own terms, and nothing
// about any database. An adapter implements it for one database and must pass the storage test suite
// (`storage-suite.ts`). Everything goes through `transaction`, so a call that writes several rows is all or nothing.
// Rules every adapter follows: an `insert` of a row that exists (same key) throws `StorageConflict`; an `update`
// of a missing row throws `StorageNotFound`; rows returned are copies, so changing one changes nothing stored;
// lists come back ordered by ID, which is creation order for UUIDv7.
import type { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EventId, InviteId, PersonId, SessionId, UserId } from "@gramstock/shared/ids";
import type { CredentialRecord, HouseholdRecord, InviteRecord, PersonRecord, SessionRecord, UserRecord } from "./records.ts";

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

  getUser(id: UserId): Promise<UserRecord | null>;
  insertUser(row: UserRecord): Promise<void>;

  /** A user has one credential. */
  getCredential(user: UserId): Promise<CredentialRecord | null>;
  insertCredential(row: CredentialRecord): Promise<void>;
  updateCredential(row: CredentialRecord): Promise<void>;

  getSessionByToken(tokenHash: string): Promise<SessionRecord | null>;
  insertSession(row: SessionRecord): Promise<void>;
  updateSession(row: SessionRecord): Promise<void>;
  /** Deleting one that isn't there is nothing. */
  deleteSession(id: SessionId): Promise<void>;
  /** Every session of a user, but `keep`. */
  deleteSessionsOfUser(user: UserId, keep: SessionId | null): Promise<void>;
  /** Deletes the sessions that expired before `cutoff`, and says how many. */
  deleteSessionsExpiredBefore(cutoff: Timestamp): Promise<number>;

  getInvite(id: InviteId): Promise<InviteRecord | null>;
  getInviteByToken(tokenHash: string): Promise<InviteRecord | null>;
  /** Every link, used and withdrawn ones too. */
  listInvites(): Promise<InviteRecord[]>;
  insertInvite(row: InviteRecord): Promise<void>;
  updateInvite(row: InviteRecord): Promise<void>;

  insertEvent(row: EventRecord): Promise<void>;
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`, and says how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface IdentityStorage {
  transaction<Result>(work: (tx: IdentityTransaction) => Promise<Result>): Promise<Result>;
}
