// The in-memory storage adapter: the shopping storage port kept in Maps. Nothing survives the process.
// Transactions run one at a time; one that throws changes nothing, since it works on a copy.
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EntryRecord } from "@gramstock/shopping-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/shopping-contract/storage";
import type { ShoppingStorage, ShoppingTransaction } from "@gramstock/shopping-contract/storage";

/** Every table, a Map from the row's ID to the row. Rows are flat (an event's data aside), so `{ ...row }` copies one. */
interface Tables {
  entries: Map<string, EntryRecord>;
  events: Map<string, EventRecord>;
}

function copyEvent(row: EventRecord): EventRecord {
  return { ...row, data: { ...row.data } };
}

/** Runs a change; a refusal thrown inside arrives as a rejection, as the port promises. */
function done(change: () => void): Promise<void> {
  return Promise.resolve().then(change);
}

function transactionOver(tables: Tables): ShoppingTransaction {
  return {
    getEntry: (id) => {
      const row = tables.entries.get(id);
      return Promise.resolve(row === undefined ? null : { ...row });
    },
    listEntries: () => Promise.resolve(Array.from(tables.entries.values(), (row) => ({ ...row })).sort((a, b) => (a.id < b.id ? -1 : 1))),
    insertEntry: (row) =>
      done(() => {
        if (tables.entries.has(row.id)) {
          throw new StorageConflict("shopping_entry");
        }
        tables.entries.set(row.id, { ...row });
      }),
    updateEntry: (row) =>
      done(() => {
        if (!tables.entries.has(row.id)) {
          throw new StorageNotFound("shopping_entry");
        }
        tables.entries.set(row.id, { ...row });
      }),
    deleteEntry: (id) => Promise.resolve(tables.entries.delete(id)),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("shopping_event");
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
export function createMemoryStorage(): ShoppingStorage {
  let tables: Tables = { entries: new Map(), events: new Map() };
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: ShoppingTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = {
          entries: new Map(Array.from(tables.entries, ([key, row]) => [key, { ...row }])),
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
