// The in-memory storage adapter: the identity storage port kept in Maps. Nothing survives the process.
// Transactions run one at a time; one that throws changes nothing, since it works on a copy.
import { StorageConflict, StorageNotFound } from "@gramstock/identity-contract/storage";
import type { IdentityStorage, IdentityTransaction } from "@gramstock/identity-contract/storage";
import type { CredentialRecord, HouseholdRecord, InviteRecord, PersonRecord, SessionRecord, UserRecord } from "@gramstock/identity-contract/records";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";

/** Every table, a Map from the row's ID to the row. Rows are flat (an event's data aside), so `{ ...row }` copies one. */
interface Tables {
  households: Map<string, HouseholdRecord>;
  people: Map<string, PersonRecord>;
  users: Map<string, UserRecord>;
  /** By user ID: a user has one. */
  credentials: Map<string, CredentialRecord>;
  sessions: Map<string, SessionRecord>;
  invites: Map<string, InviteRecord>;
  events: Map<string, EventRecord>;
}

function rows<Row extends object>(table: Map<string, Row>): Map<string, Row> {
  return new Map(Array.from(table, ([key, row]) => [key, { ...row }]));
}

function insert<Row extends object>(table: Map<string, Row>, key: string, row: Row, name: string, taken = false): Promise<void> {
  return done(() => {
    if (table.has(key) || taken) {
      throw new StorageConflict(name);
    }
    table.set(key, { ...row });
  });
}

function update<Row extends object>(table: Map<string, Row>, key: string, row: Row, name: string): Promise<void> {
  return done(() => {
    if (!table.has(key)) {
      throw new StorageNotFound(name);
    }
    table.set(key, { ...row });
  });
}

function copyEvent(row: EventRecord): EventRecord {
  return { ...row, data: { ...row.data } };
}

function copyOrNull<Row extends object>(row: Row | undefined): Row | null {
  return row === undefined ? null : { ...row };
}

/** Runs a change; a refusal thrown inside arrives as a rejection, as the port promises. */
function done(change: () => void): Promise<void> {
  return Promise.resolve().then(change);
}

function transactionOver(tables: Tables): IdentityTransaction {
  /** A user is one person. */
  const otherPersonOf = (row: PersonRecord): boolean => row.user_id !== null && Array.from(tables.people.values()).some((other) => other.user_id === row.user_id && other.id !== row.id);
  return {
    getHousehold: () => Promise.resolve(copyOrNull(tables.households.values().next().value)),
    insertHousehold: (row) =>
      done(() => {
        if (tables.households.size > 0) {
          throw new StorageConflict("identity_household");
        }
        tables.households.set(row.id, { ...row });
      }),
    updateHousehold: (row) =>
      done(() => {
        if (!tables.households.has(row.id)) {
          throw new StorageNotFound("identity_household");
        }
        tables.households.set(row.id, { ...row });
      }),

    getPerson: (id) => Promise.resolve(copyOrNull(tables.people.get(id))),
    listPeople: () => Promise.resolve(Array.from(tables.people.values(), (row) => ({ ...row })).sort((a, b) => (a.id < b.id ? -1 : 1))),
    insertPerson: (row) =>
      done(() => {
        if (tables.people.has(row.id) || otherPersonOf(row)) {
          throw new StorageConflict("identity_person");
        }
        tables.people.set(row.id, { ...row });
      }),
    updatePerson: (row) =>
      done(() => {
        if (!tables.people.has(row.id)) {
          throw new StorageNotFound("identity_person");
        }
        if (otherPersonOf(row)) {
          throw new StorageConflict("identity_person");
        }
        tables.people.set(row.id, { ...row });
      }),

    getUser: (id) => Promise.resolve(copyOrNull(tables.users.get(id))),
    insertUser: (row) => insert(tables.users, row.id, row, "identity_user"),

    getCredential: (user) => Promise.resolve(copyOrNull(tables.credentials.get(user))),
    insertCredential: (row) => insert(tables.credentials, row.user_id, row, "identity_credential"),
    updateCredential: (row) => update(tables.credentials, row.user_id, row, "identity_credential"),

    getSessionByToken: (hash) => Promise.resolve(copyOrNull(Array.from(tables.sessions.values()).find((row) => row.token_hash === hash))),
    insertSession: (row) => insert(tables.sessions, row.id, row, "identity_session", Array.from(tables.sessions.values()).some((other) => other.token_hash === row.token_hash)),
    updateSession: (row) => update(tables.sessions, row.id, row, "identity_session"),
    deleteSession: (id) =>
      done(() => {
        tables.sessions.delete(id);
      }),
    deleteSessionsOfUser: (user, keep) =>
      done(() => {
        for (const [key, row] of tables.sessions) {
          if (row.user_id === user && row.id !== keep) {
            tables.sessions.delete(key);
          }
        }
      }),
    deleteSessionsExpiredBefore: (cutoff) => {
      let deleted = 0;
      for (const [key, row] of tables.sessions) {
        if (timestampToMillis(row.expires_at) < timestampToMillis(cutoff)) {
          tables.sessions.delete(key);
          deleted += 1;
        }
      }
      return Promise.resolve(deleted);
    },

    getInvite: (id) => Promise.resolve(copyOrNull(tables.invites.get(id))),
    getInviteByToken: (hash) => Promise.resolve(copyOrNull(Array.from(tables.invites.values()).find((row) => row.token_hash === hash))),
    listInvites: () => Promise.resolve(Array.from(tables.invites.values(), (row) => ({ ...row })).sort((a, b) => (a.id < b.id ? -1 : 1))),
    insertInvite: (row) => insert(tables.invites, row.id, row, "identity_invite", Array.from(tables.invites.values()).some((other) => other.token_hash === row.token_hash)),
    updateInvite: (row) => update(tables.invites, row.id, row, "identity_invite"),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("identity_event");
        }
        tables.events.set(row.id, copyEvent(row));
      }),
    listEvents: (after, limit) =>
      Promise.resolve(
        Array.from(tables.events.values())
          .filter((row) => after === null || row.id > after)
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, limit)
          .map(copyEvent),
      ),
    deleteEventsBefore: (cutoff) => {
      let deleted = 0;
      for (const [key, row] of tables.events) {
        if (timestampToMillis(row.occurred_at) < timestampToMillis(cutoff)) {
          tables.events.delete(key);
          deleted += 1;
        }
      }
      return Promise.resolve(deleted);
    },
  };
}

/** A new, empty in-memory storage. */
export function createMemoryStorage(): IdentityStorage {
  let tables: Tables = { households: new Map(), people: new Map(), users: new Map(), credentials: new Map(), sessions: new Map(), invites: new Map(), events: new Map() };
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: IdentityTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = {
          households: rows(tables.households),
          people: rows(tables.people),
          users: rows(tables.users),
          credentials: rows(tables.credentials),
          sessions: rows(tables.sessions),
          invites: rows(tables.invites),
          events: new Map(Array.from(tables.events, ([key, row]) => [key, copyEvent(row)])),
        };
        const result = await work(transactionOver(working));
        tables = working; // only reached if `work` didn't throw
        return result;
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
