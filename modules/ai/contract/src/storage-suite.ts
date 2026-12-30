// The storage test suite every ai adapter must pass (ERD section 2): named tests that need no test framework.
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, newId } from "@gramstock/shared/ids";
import type { SettingsRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { AiStorage } from "./storage.ts";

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

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "ai.settings.changed", subject: "settings", data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => AiStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: AiStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("the settings are one row, inserted once and updated", async (storage) => {
    const row: SettingsRecord = { enabled: true, created_at: T1, updated_at: T1 };
    await expectThrows(() => storage.transaction((tx) => tx.updateSettings(row)), StorageNotFound, "update before insert");
    expectData(await storage.transaction((tx) => tx.getSettings()), null, "no settings yet");
    await storage.transaction((tx) => tx.insertSettings(row));
    await expectThrows(() => storage.transaction((tx) => tx.insertSettings(row)), StorageConflict, "second insert");
    const off: SettingsRecord = { ...row, enabled: false, updated_at: T2 };
    await storage.transaction((tx) => tx.updateSettings(off));
    expectData(await storage.transaction((tx) => tx.getSettings()), off, "after update");
  });

  add("events are listed after one, and old ones deleted", async (storage) => {
    const first = eventOf(T1);
    const second = eventOf(T2);
    await storage.transaction(async (tx) => {
      await tx.insertEvent(first);
      await tx.insertEvent(second);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listEvents(null, 10), [first, second], "all");
      expectData(await tx.listEvents(first.id, 10), [second], "after the first");
      expectData(await tx.listEvents(null, 1), [first], "limit");
      check((await tx.deleteEventsBefore(T2)) === 1, "one deleted");
    });
    expectData(await storage.transaction((tx) => tx.listEvents(null, 10)), [second], "kept");
  });

  add("a transaction that throws changes nothing", async (storage) => {
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertSettings({ enabled: true, created_at: T1, updated_at: T1 });
          throw new SuiteFailure("stop");
        }),
      SuiteFailure,
      "thrown inside",
    );
    expectData(await storage.transaction((tx) => tx.getSettings()), null, "rolled back");
  });

  return tests;
}
