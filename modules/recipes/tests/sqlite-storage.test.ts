// The SQLite adapter against the recipes storage test suite on a real file, plus what only a SQL database promises.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { storageTests } from "@gramstock/recipes-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/recipes-sqlite/sqlite-storage";
import { RecipeName, StepText } from "@gramstock/recipes-contract/records";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId, RecipeId, RecipeStepId } from "@gramstock/shared/ids";
import { migrationNames, newSqliteDatabase, newSqliteDatabaseAt } from "./sqlite-database.ts";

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

test("a database from before templates migrates with its recipes intact, and can hold templates", async () => {
  const names = migrationNames();
  const before = names.slice(0, names.findIndex((name) => name.endsWith("_templates")));
  expect(before).toHaveLength(2);
  const { db, migrateAll } = newSqliteDatabaseAt(before);
  const old = createSqliteStorage(db);
  const stamp = Timestamp.parse("2026-01-01T10:00:00.000Z");
  const times = { created_at: stamp, updated_at: stamp };
  const recipe = { id: newId(RecipeId), output_food_id: newId(FoodId), from_template_id: null, name: RecipeName.parse("Test Chili"), no_cooking: false, finished_weight_g: null, finished_weight_set_at: null, archived_at: null, ...times };
  const step = { id: newId(RecipeStepId), recipe_id: recipe.id, position: 0, text: StepText.parse("Test"), ...times };
  // In SQL, as the adapter writes columns this database doesn't have yet.
  db.run(sql`INSERT INTO recipes_recipe (id, output_food_id, name, no_cooking, created_at, updated_at) VALUES (${recipe.id}, ${recipe.output_food_id}, ${recipe.name}, 0, ${stamp}, ${stamp})`);
  db.run(sql`INSERT INTO recipes_step (id, recipe_id, position, text, created_at, updated_at) VALUES (${step.id}, ${recipe.id}, 0, ${step.text}, ${stamp}, ${stamp})`);
  await expect(old.transaction((tx) => tx.listTemplates())).rejects.toThrow();

  migrateAll();
  const migrated = createSqliteStorage(db);
  await migrated.transaction(async (tx) => {
    expect(await tx.listRecipes()).toEqual([recipe]);
    expect(await tx.listSteps(recipe.id)).toEqual([step]);
    expect(await tx.listTemplates()).toEqual([]);
  });
});

test("the adapter refuses a database with foreign keys switched off", () => {
  expect(() => createSqliteStorage(drizzle({ client: new Database(":memory:") }))).toThrow("foreign keys");
});
