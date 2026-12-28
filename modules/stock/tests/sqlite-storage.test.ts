// The SQLite adapter against stock's storage test suite, on a real database file, plus what only a SQL
// database promises: foreign keys keep a package's movements tied to it, a refused write changes nothing,
// and the adapter refuses a database with foreign keys off.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { gram } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import { MovementId, newId, PackageId } from "@gramstock/shared/ids";
import { storageTests } from "@gramstock/stock-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/stock-sqlite/sqlite-storage";
import { createStock } from "../src/stock.ts";
import { FakeCatalog } from "./fake-catalog.ts";
import { newSqliteDatabase } from "./sqlite-database.ts";
import { contextFor } from "./support.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

const STAMP = Timestamp.parse("2026-01-01T10:00:00.000Z");

test("a movement of a package that doesn't exist is refused by the database, and the refusal changes nothing", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const movement = {
    id: newId(MovementId),
    package_id: newId(PackageId),
    kind: "add" as const,
    reverses_id: null,
    amount: gram.of(500),
    cook_id: null,
    person_id: null,
    occurred_at: STAMP,
    previous_date: null,
    previous_date_origin: null,
    created_at: STAMP,
    updated_at: STAMP,
  };
  await expect(storage.transaction((tx) => tx.insertMovement(movement))).rejects.toThrow();
  expect(await storage.transaction((tx) => tx.getMovement(movement.id))).toBeNull();
});

test("the adapter refuses a database with foreign keys switched off", () => {
  const db = drizzle({ client: new Database(":memory:") });
  expect(() => createSqliteStorage(db)).toThrow("foreign keys");
});

test("a product's own values go when it picks something else, with the database checking the pick's key", async () => {
  const catalog = new FakeCatalog();
  const stock = createStock({ storage: createSqliteStorage(newSqliteDatabase()), catalog, now: () => STAMP });
  const home = contextFor();
  const beans = catalog.addProduct(home, "Test Beans", {});
  const own = await stock.setFoodShelfLife(home, { food_id: beans, expected_updated_at: null, pick: { kind: "own", values: { date_type: "best_before", sealed: { amount: 2, unit: "month" } } } });
  expect(await stock.setFoodShelfLife(home, { food_id: beans, expected_updated_at: own.updated_at, pick: { kind: "ask", date_type: "use_by" } })).toMatchObject({ pick: "ask", shelf_life: null });
});
