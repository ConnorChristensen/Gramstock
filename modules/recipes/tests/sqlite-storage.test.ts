// The SQLite adapter against the recipes storage test suite on a real file, plus what only a SQL database promises.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { storageTests } from "@gramstock/recipes-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/recipes-sqlite/sqlite-storage";
import { RecipeName, StepText } from "@gramstock/recipes-contract/records";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { migrationNames, newSqliteDatabase, newSqliteDatabaseAt } from "./sqlite-database.ts";

for (const storageTest of storageTests(() => createSqliteStorage(newSqliteDatabase()))) {
  test(`storage suite: ${storageTest.name}`, storageTest.run);
}

test("a step without its recipe is refused by the database", async () => {
  const storage = createSqliteStorage(newSqliteDatabase());
  const stamp = Timestamp.parse("2026-01-01T10:00:00.000Z");
  const id = newId(RecipeId);
  const step = { id: newId(RecipeStepId), recipe_id: id, position: 0, text: StepText.parse("Test"), original_text: null, timers: [], created_at: stamp, updated_at: stamp };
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
  const recipe = { id: newId(RecipeId), output_food_id: newId(FoodId), from_template_id: null, of_meal: false, name: RecipeName.parse("Test Chili"), type: null, no_cooking: false, finished_weight_g: null, finished_weight_set_at: null, original_ingredients: null, original_steps: null, unconverted: false, original_text: null, original_url: null, unverified: false, archived_at: null, ...times };
  const step = { id: newId(RecipeStepId), recipe_id: recipe.id, position: 0, text: StepText.parse("Test"), original_text: null, timers: [], ...times };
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

test("a database from before pasted recipes migrates with its ingredients intact", async () => {
  const names = migrationNames();
  const before = names.slice(0, names.findIndex((name) => name.endsWith("_pasted")));
  const { db, migrateAll } = newSqliteDatabaseAt(before);
  const stamp = "2026-01-01T10:00:00.000Z";
  const [id, output, stepId, line, food] = [newId(RecipeId), newId(FoodId), newId(RecipeStepId), newId(RecipeIngredientId), newId(FoodId)];
  db.run(sql`INSERT INTO recipes_recipe (id, output_food_id, name, no_cooking, created_at, updated_at) VALUES (${id}, ${output}, 'Test Chili', 0, ${stamp}, ${stamp})`);
  db.run(sql`INSERT INTO recipes_step (id, recipe_id, position, text, created_at, updated_at) VALUES (${stepId}, ${id}, 0, 'Test', ${stamp}, ${stamp})`);
  db.run(sql`INSERT INTO recipes_ingredient (id, recipe_id, step_id, position, food_id, amount, optional, created_at, updated_at) VALUES (${line}, ${id}, ${stepId}, 0, ${food}, 1500, 1, ${stamp}, ${stamp})`);

  migrateAll();
  await createSqliteStorage(db).transaction(async (tx) => {
    expect(await tx.getRecipe(id)).toMatchObject({ unconverted: false, original_ingredients: null });
    expect(await tx.listSteps(id)).toMatchObject([{ id: stepId, original_text: null }]);
    expect(await tx.listIngredients(id)).toMatchObject([{ id: line, food_id: food, amount: 1500, optional: true, original_text: null }]);
  });
  // The table was rebuilt: it still holds to its recipe.
  expect(() => db.run(sql`DELETE FROM recipes_step WHERE id = ${stepId}`)).toThrow();
});

test("E12: a stored part keeps its meaning as a minimum and a maximum", async () => {
  const names = migrationNames();
  const before = names.slice(0, names.findIndex((name) => name.endsWith("_part_counts_added")));
  const { db, migrateAll } = newSqliteDatabaseAt(before);
  const stamp = "2026-01-01T10:00:00.000Z";
  const [template, required, optional] = [newId(RecipeTemplateId), newId(RecipeTemplatePartId), newId(RecipeTemplatePartId)];
  db.run(sql`INSERT INTO recipes_template (id, name, created_at, updated_at) VALUES (${template}, 'Test Bowl', ${stamp}, ${stamp})`);
  const part = (id: string, position: number, picks: number, isOptional: number) =>
    db.run(sql`INSERT INTO recipes_template_part (id, template_id, position, kind, name, pick_count, optional, created_at, updated_at) VALUES (${id}, ${template}, ${position}, 'several_foods', 'Test Part', ${picks}, ${isOptional}, ${stamp}, ${stamp})`);
  part(required, 0, 2, 0);
  part(optional, 1, 3, 1);

  migrateAll();
  await createSqliteStorage(db).transaction(async (tx) => {
    expect(await tx.listTemplateParts(template)).toMatchObject([
      { id: required, min_count: 2, max_count: 2 },
      { id: optional, min_count: 0, max_count: 3 },
    ]);
  });
});

test("E12: every food a stored part allowed becomes a row with its amount, whatever kind the part was", async () => {
  const names = migrationNames();
  const before = names.slice(0, names.findIndex((name) => name.endsWith("_template_rows_added")));
  const { db, migrateAll } = newSqliteDatabaseAt(before);
  const stamp = "2026-01-01T10:00:00.000Z";
  const template = newId(RecipeTemplateId);
  const [category, one, several] = [newId(RecipeTemplatePartId), newId(RecipeTemplatePartId), newId(RecipeTemplatePartId)];
  const [rices, basmati, brown, egg, seeds, kimchi] = [newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId), newId(FoodId)];
  db.run(sql`INSERT INTO recipes_template (id, name, created_at, updated_at) VALUES (${template}, 'Test Bowl', ${stamp}, ${stamp})`);
  const part = (id: string, position: number, kind: string, categoryId: string | null, name: string | null, amount: number | null) =>
    db.run(sql`INSERT INTO recipes_template_part (id, template_id, position, kind, category_id, name, amount_each, created_at, updated_at) VALUES (${id}, ${template}, ${position}, ${kind}, ${categoryId}, ${name}, ${amount}, ${stamp}, ${stamp})`);
  const choice = (partId: string, food: string, amount: number | null) =>
    db.run(sql`INSERT INTO recipes_template_choice (part_id, food_id, amount_each, created_at, updated_at) VALUES (${partId}, ${food}, ${amount}, ${stamp}, ${stamp})`);
  part(category, 0, "category", rices, null, 80);
  part(one, 1, "one_food", null, null, 60);
  part(several, 2, "several_foods", null, "Garnish", null);
  choice(category, brown, null);
  choice(category, basmati, null);
  choice(one, egg, null);
  choice(several, seeds, 5);
  choice(several, kimchi, 40);

  migrateAll();
  await createSqliteStorage(db).transaction(async (tx) => {
    expect((await tx.listTemplateParts(template)).map((row) => String(row.name))).toEqual(["null", "null", "Garnish"]);
    const rows = await tx.listTemplateRows(template);
    const of = (id: string) => rows.filter((row) => row.part_id === id).map((row) => [row.food_id, row.position, Number(row.amount_each)]);
    expect([of(category), of(one), of(several)]).toEqual([
      [[basmati, 0, 80], [brown, 1, 80]],
      [[egg, 0, 60]],
      [[seeds, 0, 5], [kimchi, 1, 40]],
    ]);
    expect(await tx.listTemplateChoices(template)).toEqual([]);
  });
});

test("the adapter refuses a database with foreign keys switched off", () => {
  expect(() => createSqliteStorage(drizzle({ client: new Database(":memory:") }))).toThrow("foreign keys");
});
