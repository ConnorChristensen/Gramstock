// The in-memory storage adapter: the identity storage port kept in Maps. Nothing survives the process.
// Transactions run one at a time; one that throws changes nothing, since it works on a copy.
import { StorageConflict, StorageNotFound } from "@gramstock/identity-contract/storage";
import type { IdentityStorage, IdentityTransaction } from "@gramstock/identity-contract/storage";
import type { HouseholdRecord, PersonRecord } from "@gramstock/identity-contract/records";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";

/** Every table, a Map from the row's ID to the row. Rows are flat (an event's data aside), so `{ ...row }` copies one. */
interface Tables {
  households: Map<string, HouseholdRecord>;
  people: Map<string, PersonRecord>;
  events: Map<string, EventRecord>;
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
  let tables: Tables = { households: new Map(), people: new Map(), events: new Map() };
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: IdentityTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = {
          households: new Map(Array.from(tables.households, ([key, row]) => [key, { ...row }])),
          people: new Map(Array.from(tables.people, ([key, row]) => [key, { ...row }])),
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
