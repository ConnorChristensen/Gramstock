// The SQLite adapter against stock's storage test suite, on a real database file, plus what only a SQL
// database promises: foreign keys keep a package's movements tied to it, a refused write changes nothing,
// and the adapter refuses a database with foreign keys off.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { gram } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, HouseholdId, MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { storageTests } from "@gramstock/stock-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/stock-sqlite/sqlite-storage";
import { newSqliteDatabase } from "./sqlite-database.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

const STAMP = Timestamp.parse("2026-01-01T10:00:00.000Z");

test("a movement of a package that doesn't exist is refused by the database, and the refusal changes nothing", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const household = newId(HouseholdId);
  const movement = {
    id: newId(MovementId),
    household_id: household,
    package_id: newId(PackageId),
    kind: "add" as const,
    reverses_id: null,
    amount: gram.of(500),
    person_id: null,
    occurred_at: STAMP,
    previous_date: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
  await expect(storage.transaction((tx) => tx.insertMovement(movement))).rejects.toThrow();
  expect(await storage.transaction((tx) => tx.getMovement(household, movement.id))).toBeNull();
});

test("a movement can't belong to a package of another household", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const mine = newId(HouseholdId);
  const theirs = newId(HouseholdId);
  const packageId = newId(PackageId);
  await storage.transaction((tx) =>
    tx.insertPackage({
      id: packageId,
      household_id: theirs,
      product_id: newId(FoodId),
      size: gram.of(500),
      remaining: gram.of(500),
      opened_at: null,
      frozen: false,
      frozen_at: null,
      thawed_at: null,
      date: null,
      date_origin: "default",
      added_via: "manual",
      removed_at: null,
      removed_as: null,
      created_at: STAMP,
      updated_at: STAMP,
    }),
  );
  const movement = { id: newId(MovementId), household_id: mine, package_id: packageId, kind: "add" as const, reverses_id: null, amount: null, person_id: null, occurred_at: STAMP, previous_date: null, created_at: STAMP, updated_at: STAMP };
  await expect(storage.transaction((tx) => tx.insertMovement(movement))).rejects.toThrow();
});

test("the adapter refuses a database with foreign keys switched off", () => {
  const db = drizzle({ client: new Database(":memory:") });
  expect(() => createSqliteStorage(db)).toThrow("foreign keys");
});
