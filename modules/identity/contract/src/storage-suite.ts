// The storage test suite every identity adapter must pass (ERD section 2). It is a list of named tests that need no
// test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { TimeZone, Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { EventId, HouseholdId, newId, PersonId, UserId } from "@gramstock/shared/ids";
import { Locale } from "@gramstock/shared/request-context";
import { CountryCode, HouseholdName, PersonName } from "./records.ts";
import type { HouseholdRecord, PersonRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { IdentityStorage } from "./storage.ts";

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

function household(name: string): HouseholdRecord {
  return {
    id: newId(HouseholdId),
    name: HouseholdName.parse(name),
    time_zone: TimeZone.parse("Europe/London"),
    locale: Locale.parse("en-GB"),
    country: CountryCode.parse("GB"),
    created_at: T1,
    updated_at: T1,
  };
}

function person(name: string): PersonRecord {
  return { id: newId(PersonId), user_id: null, display_name: PersonName.parse(name), colour: "blue", role: "member", archived_at: null, created_at: T1, updated_at: T1 };
}

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "identity.person.changed", subject: newId(PersonId), data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => IdentityStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: IdentityStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("there is one household, read and updated", async (storage) => {
    expectData(await storage.transaction((tx) => tx.getHousehold()), null, "before set up");
    await expectThrows(() => storage.transaction((tx) => tx.updateHousehold(household("Test Missing"))), StorageNotFound, "missing");
    const row = household("Test House");
    await storage.transaction((tx) => tx.insertHousehold(row));
    expectData(await storage.transaction((tx) => tx.getHousehold()), row, "getHousehold");
    await expectThrows(() => storage.transaction((tx) => tx.insertHousehold(household("Test Second"))), StorageConflict, "a second household");
    const changed = { ...row, name: HouseholdName.parse("Test Home"), time_zone: TimeZone.parse("Asia/Tokyo"), updated_at: T2 };
    await storage.transaction((tx) => tx.updateHousehold(changed));
    expectData(await storage.transaction((tx) => tx.getHousehold()), changed, "updated");
  });

  add("people are read by ID and listed by ID, removed ones too", async (storage) => {
    const [first, second] = [person("Test One"), { ...person("Test Two"), user_id: newId(UserId), role: "owner" as const }];
    await storage.transaction(async (tx) => {
      await tx.insertPerson(second);
      await tx.insertPerson(first);
    });
    const removed = { ...first, colour: "violet" as const, archived_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updatePerson(removed));
    await storage.transaction(async (tx) => {
      expectData(await tx.getPerson(first.id), removed, "getPerson");
      expectData(await tx.getPerson(newId(PersonId)), null, "unknown person");
      expectData(await tx.listPeople(), [removed, second], "listPeople");
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertPerson(second)), StorageConflict, "same ID");
    await expectThrows(() => storage.transaction((tx) => tx.insertPerson({ ...person("Test Three"), user_id: second.user_id })), StorageConflict, "same user");
    await expectThrows(() => storage.transaction((tx) => tx.updatePerson(person("Test Missing"))), StorageNotFound, "missing");
  });

  add("a row read is a copy", async (storage) => {
    const row = person("Test One");
    await storage.transaction((tx) => tx.insertPerson(row));
    const read = await storage.transaction((tx) => tx.getPerson(row.id));
    if (read !== null) {
      read.colour = "pink";
    }
    expectData(await storage.transaction((tx) => tx.getPerson(row.id)), row, "unchanged");
  });

  add("a failed transaction leaves nothing behind", async (storage) => {
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertHousehold(household("Test House"));
          await tx.insertPerson(person("Test One"));
          await tx.insertEvent(eventOf(T1));
          throw new StorageNotFound("on purpose");
        }),
      StorageNotFound,
      "the error is passed on",
    );
    await storage.transaction(async (tx) => {
      expectData(await tx.getHousehold(), null, "no household");
      expectData(await tx.listPeople(), [], "nobody");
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
