// The SQLite adapter against the shopping storage test suite on a real file, plus what only this database needs.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { storageTests } from "@gramstock/shopping-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/shopping-sqlite/sqlite-storage";
import { newSqliteDatabase } from "./sqlite-database.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

test("the adapter refuses a database with foreign keys switched off", () => {
  expect(() => createSqliteStorage(drizzle({ client: new Database(":memory:") }))).toThrow("foreign keys");
});
