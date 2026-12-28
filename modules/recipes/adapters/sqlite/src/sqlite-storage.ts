// The recipes storage port on SQLite, through Drizzle. The adapter never opens a database: the host gives it a
// Drizzle database with a synchronous driver, already migrated and with foreign keys switched on.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`.
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like any
// other input (ERD section 11).
import { asc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import { CookRecord, IngredientRecord, RecipeRecord, StepRecord, TemplateChoiceRecord, TemplatePartRecord, TemplateRecord, TemplateRowRecord } from "@gramstock/recipes-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/recipes-contract/storage";
import type { RecipesStorage, RecipesTransaction } from "@gramstock/recipes-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { RecipeTemplateId } from "@gramstock/shared/ids";
import type { Serializer } from "@gramstock/shared/serializer";
import { recipesCook, recipesEvent, recipesIngredient, recipesRecipe, recipesStep, recipesTemplate, recipesTemplateChoice, recipesTemplatePart, recipesTemplateRow } from "./schema.ts";

/** A Drizzle SQLite database with a synchronous driver (`bun:sqlite`, better-sqlite3). */
export type SqliteDatabase = SQLiteAsyncDatabase<"sync", unknown>;

export interface SqliteStorageOptions {
  /** Makes transactions wait for each other. Give every adapter that shares this connection the same one. */
  readonly serialize?: Serializer;
}

const ForeignKeysPragma = z.array(z.object({ foreign_keys: z.number() }));

/** Runs a synchronous database call so that a failure arrives as a rejection, as the port promises. */
function run<Result>(work: () => Result): Promise<Result> {
  return Promise.resolve().then(work);
}

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): RecipesStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the recipes SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const partIdsOf = (templateId: RecipeTemplateId) => db.select({ id: recipesTemplatePart.id }).from(recipesTemplatePart).where(eq(recipesTemplatePart.template_id, templateId));

  const tx: RecipesTransaction = {
    getRecipe: (id) =>
      run(() => {
        const row = db.select().from(recipesRecipe).where(eq(recipesRecipe.id, id)).get();
        return row === undefined ? null : RecipeRecord.parse(row);
      }),
    getRecipeByOutput: (foodId) =>
      run(() => {
        const row = db.select().from(recipesRecipe).where(eq(recipesRecipe.output_food_id, foodId)).get();
        return row === undefined ? null : RecipeRecord.parse(row);
      }),
    listRecipes: () => run(() => db.select().from(recipesRecipe).all().map((row) => RecipeRecord.parse(row))),
    insertRecipe: (row) =>
      run(() => {
        const made = db.insert(recipesRecipe).values(row).onConflictDoNothing().returning({ id: recipesRecipe.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("recipes_recipe");
        }
      }),
    updateRecipe: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(recipesRecipe).set(changes).where(eq(recipesRecipe.id, id)).returning({ id: recipesRecipe.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("recipes_recipe");
        }
      }),

    getStep: (id) =>
      run(() => {
        const row = db.select().from(recipesStep).where(eq(recipesStep.id, id)).get();
        return row === undefined ? null : StepRecord.parse(row);
      }),
    getIngredient: (id) =>
      run(() => {
        const row = db.select().from(recipesIngredient).where(eq(recipesIngredient.id, id)).get();
        return row === undefined ? null : IngredientRecord.parse(row);
      }),
    listSteps: (recipeId) =>
      run(() =>
        db
          .select()
          .from(recipesStep)
          .where(eq(recipesStep.recipe_id, recipeId))
          .orderBy(asc(recipesStep.position))
          .all()
          .map((row) => StepRecord.parse(row)),
      ),
    listIngredients: (recipeId) =>
      run(() =>
        db
          .select()
          .from(recipesIngredient)
          .where(eq(recipesIngredient.recipe_id, recipeId))
          .all()
          .map((row) => IngredientRecord.parse(row)),
      ),
    listAllIngredients: () => run(() => db.select().from(recipesIngredient).all().map((row) => IngredientRecord.parse(row))),
    replaceContents: (recipeId, steps, ingredients) =>
      run(() => {
        // Ingredients first: they refer to the steps.
        db.delete(recipesIngredient).where(eq(recipesIngredient.recipe_id, recipeId)).run();
        db.delete(recipesStep).where(eq(recipesStep.recipe_id, recipeId)).run();
        for (const row of steps) {
          db.insert(recipesStep).values(row).run();
        }
        for (const row of ingredients) {
          db.insert(recipesIngredient).values(row).run();
        }
      }),

    getTemplate: (id) =>
      run(() => {
        const row = db.select().from(recipesTemplate).where(eq(recipesTemplate.id, id)).get();
        return row === undefined ? null : TemplateRecord.parse(row);
      }),
    listTemplates: () => run(() => db.select().from(recipesTemplate).all().map((row) => TemplateRecord.parse(row))),
    insertTemplate: (row) =>
      run(() => {
        const made = db.insert(recipesTemplate).values(row).onConflictDoNothing().returning({ id: recipesTemplate.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("recipes_template");
        }
      }),
    updateTemplate: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(recipesTemplate).set(changes).where(eq(recipesTemplate.id, id)).returning({ id: recipesTemplate.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("recipes_template");
        }
      }),
    getTemplatePart: (id) =>
      run(() => {
        const row = db.select().from(recipesTemplatePart).where(eq(recipesTemplatePart.id, id)).get();
        return row === undefined ? null : TemplatePartRecord.parse(row);
      }),
    listTemplateParts: (templateId) =>
      run(() =>
        db
          .select()
          .from(recipesTemplatePart)
          .where(templateId === null ? undefined : eq(recipesTemplatePart.template_id, templateId))
          .orderBy(asc(recipesTemplatePart.position))
          .all()
          .map((row) => TemplatePartRecord.parse(row)),
      ),
    listTemplateChoices: (templateId) =>
      run(() =>
        db
          .select()
          .from(recipesTemplateChoice)
          .where(templateId === null ? undefined : inArray(recipesTemplateChoice.part_id, partIdsOf(templateId)))
          .all()
          .map((row) => TemplateChoiceRecord.parse(row)),
      ),
    listTemplateRows: (templateId) =>
      run(() =>
        db
          .select()
          .from(recipesTemplateRow)
          .where(templateId === null ? undefined : inArray(recipesTemplateRow.part_id, partIdsOf(templateId)))
          .orderBy(asc(recipesTemplateRow.position))
          .all()
          .map((row) => TemplateRowRecord.parse(row)),
      ),
    replaceTemplateParts: (templateId, parts, rows, choices) =>
      run(() => {
        // Choices first: they refer to the rows, and the rows to the parts.
        db.delete(recipesTemplateChoice).where(inArray(recipesTemplateChoice.part_id, partIdsOf(templateId))).run();
        db.delete(recipesTemplateRow).where(inArray(recipesTemplateRow.part_id, partIdsOf(templateId))).run();
        db.delete(recipesTemplatePart).where(eq(recipesTemplatePart.template_id, templateId)).run();
        for (const row of parts) {
          db.insert(recipesTemplatePart).values(row).run();
        }
        for (const row of rows) {
          db.insert(recipesTemplateRow).values(row).run();
        }
        for (const row of choices) {
          db.insert(recipesTemplateChoice).values(row).run();
        }
      }),

    getCook: (id) =>
      run(() => {
        const row = db.select().from(recipesCook).where(eq(recipesCook.id, id)).get();
        return row === undefined ? null : CookRecord.parse(row);
      }),
    listCooks: (recipeId) =>
      run(() =>
        db
          .select()
          .from(recipesCook)
          .where(recipeId === null ? undefined : eq(recipesCook.recipe_id, recipeId))
          .all()
          .map((row) => CookRecord.parse(row)),
      ),
    insertCook: (row) =>
      run(() => {
        const made = db.insert(recipesCook).values(row).onConflictDoNothing().returning({ id: recipesCook.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("recipes_cook");
        }
      }),
    updateCook: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(recipesCook).set(changes).where(eq(recipesCook.id, id)).returning({ id: recipesCook.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("recipes_cook");
        }
      }),

    insertEvent: (row) =>
      run(() => {
        const made = db
          .insert(recipesEvent)
          .values({ ...row, data: JSON.stringify(row.data) })
          .onConflictDoNothing()
          .returning({ id: recipesEvent.id })
          .all();
        if (made.length === 0) {
          throw new StorageConflict("recipes_event");
        }
      }),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(recipesEvent)
          .where(after === null ? undefined : gt(recipesEvent.id, after))
          .orderBy(asc(recipesEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
    deleteEventsBefore: (cutoff) => run(() => db.delete(recipesEvent).where(lt(recipesEvent.occurred_at, cutoff)).returning({ id: recipesEvent.id }).all().length),
  };

  return {
    transaction<Result>(work: (inside: RecipesTransaction) => Promise<Result>): Promise<Result> {
      return serialize(async () => {
        db.run(sql`BEGIN`);
        try {
          const result = await work(tx);
          db.run(sql`COMMIT`);
          return result;
        } catch (error) {
          db.run(sql`ROLLBACK`);
          throw error;
        }
      });
    },
  };
}
