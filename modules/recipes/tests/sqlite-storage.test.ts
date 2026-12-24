// The SQLite adapter against the recipes storage test suite on a real file, plus what only a SQL database promises.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { storageTests } from "@gramstock/recipes-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/recipes-sqlite/sqlite-storage";
import { StepText } from "@gramstock/recipes-contract/records";
import { Timestamp } from "@gramstock/shared/dates";
import { newId, RecipeId, RecipeStepId } from "@gramstock/shared/ids";
import { newSqliteDatabase } from "./sqlite-database.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

test("a step without its recipe is refused by the database", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const stamp = Timestamp.parse("2026-01-01T10:00:00.000Z");
  const id = newId(RecipeId);
  const step = { id: newId(RecipeStepId), recipe_id: id, position: 0, text: StepText.parse("Test"), created_at: stamp, updated_at: stamp };
  await expect(storage.transaction((tx) => tx.replaceContents(id, [step], []))).rejects.toThrow();
});

test("the adapter refuses a database with foreign keys switched off", () => {
  expect(() => createSqliteStorage(drizzle({ client: new Database(":memory:") }))).toThrow("foreign keys");
});
