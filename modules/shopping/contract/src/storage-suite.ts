// The storage test suite every shopping adapter must pass (ERD section 2). It is a list of named tests that need no
// test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { gram } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, FoodId, newId, PersonId, ShoppingEntryId } from "@gramstock/shared/ids";
import { FreeText } from "./records.ts";
import type { EntryRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { ShoppingStorage } from "./storage.ts";

export class SuiteFailure extends Error {
  constructor(what: string) {
    super(what);
    this.name = "SuiteFailure";
  }
}

export interface StorageTest {
  readonly name: string;
  readonly run: () => Promise<void>;
}

function check(condition: boolean, what: string): void {
  if (!condition) {
    throw new SuiteFailure(what);
  }
}

/** Plain data (rows, arrays of rows) compared by content, whatever the order of a row's fields. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    typeof inner === "object" && inner !== null && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner,
  );
}

function expectData(actual: unknown, expected: unknown, what: string): void {
  check(canonical(actual) === canonical(expected), `${what}: expected ${canonical(expected)}, got ${canonical(actual)}`);
}

async function expectThrows(work: () => Promise<unknown>, kind: abstract new (...args: never[]) => Error, what: string): Promise<void> {
  try {
    await work();
  } catch (error) {
    check(error instanceof kind, `${what}: threw ${String(error)} instead of ${kind.name}`);
    return;
  }
  throw new SuiteFailure(`${what}: did not throw`);
}

const T1 = Timestamp.parse("2026-01-01T10:00:00.000Z");
const T2 = Timestamp.parse("2026-01-01T11:00:00.000Z");

/** A row for a food with an amount. */
function entry(): EntryRecord {
  return { id: newId(ShoppingEntryId), food_id: newId(FoodId), free_text: null, amount: gram.of(200), packages: null, origin: "manual", added_by: newId(PersonId), checked_at: null, checked_by: null, put_away_at: null, created_at: T1, updated_at: T1 };
}

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "shopping.entry.changed", subject: newId(ShoppingEntryId), data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => ShoppingStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: ShoppingStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("entries are read by ID and listed by ID", async (storage) => {
    const first = entry();
    const second: EntryRecord = { ...entry(), food_id: null, free_text: FreeText.parse("Test candles"), amount: null, packages: 1, origin: "plan", added_by: null };
    await storage.transaction(async (tx) => {
      await tx.insertEntry(second);
      await tx.insertEntry(first);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.getEntry(first.id), first, "getEntry");
      expectData(await tx.getEntry(newId(ShoppingEntryId)), null, "unknown entry");
      expectData(await tx.listEntries(), [first, second], "listEntries");
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertEntry(second)), StorageConflict, "same ID");
  });

  add("an entry is updated and deleted", async (storage) => {
    const row = entry();
    await storage.transaction((tx) => tx.insertEntry(row));
    const ticked: EntryRecord = { ...row, amount: null, checked_at: T2, checked_by: newId(PersonId), put_away_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updateEntry(ticked));
    expectData(await storage.transaction((tx) => tx.getEntry(row.id)), ticked, "updated");
    await expectThrows(() => storage.transaction((tx) => tx.updateEntry(entry())), StorageNotFound, "missing");
    check(await storage.transaction((tx) => tx.deleteEntry(row.id)), "deleted");
    check(!(await storage.transaction((tx) => tx.deleteEntry(row.id))), "deleted once");
    expectData(await storage.transaction((tx) => tx.listEntries()), [], "gone");
  });

  add("a row read is a copy", async (storage) => {
    const row = entry();
    await storage.transaction((tx) => tx.insertEntry(row));
    const read = await storage.transaction((tx) => tx.getEntry(row.id));
    if (read !== null) {
      read.origin = "plan";
    }
    expectData(await storage.transaction((tx) => tx.getEntry(row.id)), row, "unchanged");
  });

  add("a failed transaction leaves nothing behind", async (storage) => {
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertEntry(entry());
          await tx.insertEvent(eventOf(T1));
          throw new StorageNotFound("on purpose");
        }),
      StorageNotFound,
      "the error is passed on",
    );
    await storage.transaction(async (tx) => {
      expectData(await tx.listEntries(), [], "no entry");
      expectData(await tx.listEvents(null, 10), [], "no event");
    });
  });

  add("events are read after one, oldest first, and old ones deleted", async (storage) => {
    const [old, newer] = [eventOf(T1), eventOf(T2)];
    await storage.transaction(async (tx) => {
      await tx.insertEvent(old);
      await tx.insertEvent(newer);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listEvents(null, 10), [old, newer], "all");
      expectData(await tx.listEvents(null, 1), [old], "limit");
      expectData(await tx.listEvents(old.id, 10), [newer], "after");
      check((await tx.deleteEventsBefore(T2)) === 1, "one deleted");
      expectData(await tx.listEvents(null, 10), [newer], "what is left");
    });
  });

  return tests;
}
