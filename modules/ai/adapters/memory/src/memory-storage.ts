// The ai storage port kept in memory. Transactions run one at a time; one that throws changes nothing.
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { SettingsRecord } from "@gramstock/ai-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/ai-contract/storage";
import type { AiStorage, AiTransaction } from "@gramstock/ai-contract/storage";

interface Tables {
  settings: SettingsRecord | null;
  events: Map<string, EventRecord>;
}

function copyEvent(row: EventRecord): EventRecord {
  return { ...row, data: { ...row.data } };
}

function done(change: () => void): Promise<void> {
  return Promise.resolve().then(change);
}

function transactionOver(tables: Tables): AiTransaction {
  return {
    getSettings: () => Promise.resolve(tables.settings === null ? null : { ...tables.settings }),
    insertSettings: (row) =>
      done(() => {
        if (tables.settings !== null) {
          throw new StorageConflict("ai_household_settings");
        }
        tables.settings = { ...row };
      }),
    updateSettings: (row) =>
      done(() => {
        if (tables.settings === null) {
          throw new StorageNotFound("ai_household_settings");
        }
        tables.settings = { ...row };
      }),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("ai_event");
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

export function createMemoryStorage(): AiStorage {
  let tables: Tables = { settings: null, events: new Map() };
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: AiTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = { settings: tables.settings, events: new Map(tables.events) };
        const result = await work(transactionOver(working));
        tables = working;
        return result;
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
