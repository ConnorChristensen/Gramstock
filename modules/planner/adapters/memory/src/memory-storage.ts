// The in-memory storage adapter: the planner storage port kept in Maps. Nothing survives the process.
// Transactions run one at a time; one that throws changes nothing, since it works on a copy.
import { StorageConflict, StorageNotFound } from "@gramstock/planner-contract/storage";
import type { PlannerStorage, PlannerTransaction } from "@gramstock/planner-contract/storage";
import type { DishRecord, EntryRecord, HouseholdSettingsRecord, PersonSettingsRecord, PortionRecord, SkipRecord, SlotRecord, SlotShareRecord } from "@gramstock/planner-contract/records";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";

/** Every table, a Map from the row's key to the row. Rows are flat (an event's data aside), so `{ ...row }` copies one. */
interface Tables {
  settings: Map<string, HouseholdSettingsRecord>;
  slots: Map<string, SlotRecord>;
  people: Map<string, PersonSettingsRecord>;
  entries: Map<string, EntryRecord>;
  dishes: Map<string, DishRecord>;
  portions: Map<string, PortionRecord>;
  shares: Map<string, SlotShareRecord>;
  skips: Map<string, SkipRecord>;
  events: Map<string, EventRecord>;
}

function copied<Row extends object>(table: ReadonlyMap<string, Row>): Map<string, Row> {
  return new Map(Array.from(table, ([key, row]) => [key, { ...row }]));
}

/** The rows, in the order of their keys. */
function sorted<Row extends object>(table: ReadonlyMap<string, Row>): Row[] {
  return [...table].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => ({ ...row }));
}

/** Runs a change; a refusal thrown inside arrives as a rejection, as the port promises. */
function done(change: () => void): Promise<void> {
  return Promise.resolve().then(change);
}

function insert<Row extends object>(table: Map<string, Row>, key: string, row: Row, name: string): Promise<void> {
  return done(() => {
    if (table.has(key)) {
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

function copyOrNull<Row extends object>(row: Row | undefined): Row | null {
  return row === undefined ? null : { ...row };
}

function transactionOver(tables: Tables): PlannerTransaction {
  const SETTINGS = "household";
  const portionKey = (row: PortionRecord): string => `${row.entry_id} ${row.person_id}`;
  return {
    getSettings: () => Promise.resolve(copyOrNull(tables.settings.get(SETTINGS))),
    insertSettings: (row) => insert(tables.settings, SETTINGS, row, "planner_household_settings"),
    updateSettings: (row) => update(tables.settings, SETTINGS, row, "planner_household_settings"),

    listSlots: () => Promise.resolve(sorted(tables.slots)),
    insertSlot: (row) => insert(tables.slots, row.id, row, "planner_slot"),
    updateSlot: (row) => update(tables.slots, row.id, row, "planner_slot"),

    listPersonSettings: () => Promise.resolve(sorted(tables.people)),
    putPersonSettings: (row) => done(() => void tables.people.set(row.person_id, { ...row })),

    getEntry: (id) => Promise.resolve(copyOrNull(tables.entries.get(id))),
    listEntries: (from, to) => Promise.resolve(sorted(tables.entries).filter((row) => row.date >= from && row.date <= to)),
    listEntriesEating: (dishes) => Promise.resolve(sorted(tables.entries).filter((row) => row.batch_dish_id !== null && dishes.includes(row.batch_dish_id))),
    insertEntry: (row) => insert(tables.entries, row.id, row, "planner_entry"),
    updateEntry: (row) => update(tables.entries, row.id, row, "planner_entry"),
    deleteEntry: (id) =>
      done(() => {
        tables.entries.delete(id);
        for (const [key, dish] of tables.dishes) {
          if (dish.entry_id === id) {
            tables.dishes.delete(key);
          }
        }
        for (const [key, portion] of tables.portions) {
          if (portion.entry_id === id) {
            tables.portions.delete(key);
          }
        }
      }),

    getDish: (id) => Promise.resolve(copyOrNull(tables.dishes.get(id))),
    listDishes: (entries) => Promise.resolve(sorted(tables.dishes).filter((row) => entries.includes(row.entry_id))),
    getDishByCook: (cook) => Promise.resolve(sorted(tables.dishes).find((row) => row.cook_id === cook) ?? null),
    insertDish: (row) => insert(tables.dishes, row.id, row, "planner_dish"),
    updateDish: (row) => update(tables.dishes, row.id, row, "planner_dish"),

    listPortions: (entries) => Promise.resolve(sorted(tables.portions).filter((row) => entries.includes(row.entry_id))),
    setPortions: (entry, rows) =>
      done(() => {
        for (const [key, portion] of tables.portions) {
          if (portion.entry_id === entry) {
            tables.portions.delete(key);
          }
        }
        for (const row of rows) {
          tables.portions.set(portionKey(row), { ...row });
        }
      }),

    listSlotShares: () => Promise.resolve(sorted(tables.shares)),
    setSlotShares: (person, rows) =>
      done(() => {
        for (const [key, share] of tables.shares) {
          if (share.person_id === person) {
            tables.shares.delete(key);
          }
        }
        for (const row of rows) {
          tables.shares.set(`${row.person_id} ${row.slot_id}`, { ...row });
        }
      }),

    listSkips: (from, to) => Promise.resolve(sorted(tables.skips).filter((row) => row.date >= from && row.date <= to)),
    insertSkip: (row) => insert(tables.skips, `${row.date} ${row.slot_id} ${row.person_id}`, row, "planner_skip"),
    deleteSkip: (date, slot, person) => done(() => void tables.skips.delete(`${date} ${slot} ${person}`)),

    insertEvent: (row) => insert(tables.events, row.id, { ...row, data: { ...row.data } }, "planner_event"),
    listEvents: (after, limit) =>
      Promise.resolve(
        sorted(tables.events)
          .filter((row) => after === null || row.id > after)
          .slice(0, limit)
          .map((row) => ({ ...row, data: { ...row.data } })),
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
export function createMemoryStorage(): PlannerStorage {
  let tables: Tables = { settings: new Map(), slots: new Map(), people: new Map(), entries: new Map(), dishes: new Map(), portions: new Map(), shares: new Map(), skips: new Map(), events: new Map() };
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: PlannerTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = {
          settings: copied(tables.settings),
          slots: copied(tables.slots),
          people: copied(tables.people),
          entries: copied(tables.entries),
          dishes: copied(tables.dishes),
          portions: copied(tables.portions),
          shares: copied(tables.shares),
          skips: copied(tables.skips),
          events: copied(tables.events),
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
