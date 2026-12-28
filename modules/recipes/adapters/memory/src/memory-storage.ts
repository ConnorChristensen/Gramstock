// The in-memory storage adapter: the recipes storage port kept in Maps. Nothing survives the process.
// Transactions run one at a time; one that throws changes nothing, since it works on a copy.
import { StorageConflict, StorageNotFound } from "@gramstock/recipes-contract/storage";
import type { RecipesStorage, RecipesTransaction } from "@gramstock/recipes-contract/storage";
import type { CookRecord, IngredientRecord, RecipeRecord, StepRecord, TemplateChoiceRecord, TemplatePartRecord, TemplateRecord, TemplateRowRecord } from "@gramstock/recipes-contract/records";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";

/** Every table, a Map from the row's ID (a template row's or choice's part and food) to the row. Rows are flat (an event's data aside), so `{ ...row }` copies one. */
interface Tables {
  recipes: Map<string, RecipeRecord>;
  steps: Map<string, StepRecord>;
  ingredients: Map<string, IngredientRecord>;
  templates: Map<string, TemplateRecord>;
  templateParts: Map<string, TemplatePartRecord>;
  templateRows: Map<string, TemplateRowRecord>;
  templateChoices: Map<string, TemplateChoiceRecord>;
  cooks: Map<string, CookRecord>;
  events: Map<string, EventRecord>;
}

function copyTable<Row extends object>(table: Map<string, Row>): Map<string, Row> {
  return new Map(Array.from(table, ([key, row]) => [key, { ...row }]));
}

function copyEvent(row: EventRecord): EventRecord {
  return { ...row, data: { ...row.data } };
}

function copyOrNull<Row extends object>(row: Row | undefined): Row | null {
  return row === undefined ? null : { ...row };
}

function rowsOf<Row extends object>(table: Map<string, Row>, matches: (row: Row) => boolean = () => true): Row[] {
  return Array.from(table.values())
    .filter(matches)
    .map((row) => ({ ...row }));
}

/** Runs a change; a refusal thrown inside arrives as a rejection, as the port promises. */
function done(change: () => void): Promise<void> {
  return Promise.resolve().then(change);
}

function transactionOver(tables: Tables): RecipesTransaction {
  /** A dish belongs to one recipe. */
  const otherRecipeOf = (row: RecipeRecord): boolean => Array.from(tables.recipes.values()).some((other) => other.output_food_id === row.output_food_id && other.id !== row.id);
  const isPartOf = (partId: string, templateId: string): boolean => tables.templateParts.get(partId)?.template_id === templateId;
  return {
    getRecipe: (id) => Promise.resolve(copyOrNull(tables.recipes.get(id))),
    getRecipeByOutput: (foodId) => Promise.resolve(copyOrNull(Array.from(tables.recipes.values()).find((row) => row.output_food_id === foodId))),
    listRecipes: () => Promise.resolve(rowsOf(tables.recipes)),
    insertRecipe: (row) =>
      done(() => {
        if (tables.recipes.has(row.id) || otherRecipeOf(row)) {
          throw new StorageConflict("recipes_recipe");
        }
        tables.recipes.set(row.id, { ...row });
      }),
    updateRecipe: (row) =>
      done(() => {
        if (!tables.recipes.has(row.id)) {
          throw new StorageNotFound("recipes_recipe");
        }
        if (otherRecipeOf(row)) {
          throw new StorageConflict("recipes_recipe");
        }
        tables.recipes.set(row.id, { ...row });
      }),

    getStep: (id) => Promise.resolve(copyOrNull(tables.steps.get(id))),
    getIngredient: (id) => Promise.resolve(copyOrNull(tables.ingredients.get(id))),
    listSteps: (recipeId) => Promise.resolve(rowsOf(tables.steps, (row) => row.recipe_id === recipeId).sort((a, b) => a.position - b.position)),
    listIngredients: (recipeId) => Promise.resolve(rowsOf(tables.ingredients, (row) => row.recipe_id === recipeId)),
    listAllIngredients: () => Promise.resolve(rowsOf(tables.ingredients)),
    replaceContents: (recipeId, steps, ingredients) =>
      done(() => {
        for (const table of [tables.ingredients, tables.steps]) {
          for (const [key, row] of table) {
            if (row.recipe_id === recipeId) {
              table.delete(key);
            }
          }
        }
        for (const row of steps) {
          if (tables.steps.has(row.id)) {
            throw new StorageConflict("recipes_step");
          }
          tables.steps.set(row.id, { ...row });
        }
        for (const row of ingredients) {
          if (tables.ingredients.has(row.id)) {
            throw new StorageConflict("recipes_ingredient");
          }
          tables.ingredients.set(row.id, { ...row });
        }
      }),

    getTemplate: (id) => Promise.resolve(copyOrNull(tables.templates.get(id))),
    listTemplates: () => Promise.resolve(rowsOf(tables.templates)),
    insertTemplate: (row) =>
      done(() => {
        if (tables.templates.has(row.id)) {
          throw new StorageConflict("recipes_template");
        }
        tables.templates.set(row.id, { ...row });
      }),
    updateTemplate: (row) =>
      done(() => {
        if (!tables.templates.has(row.id)) {
          throw new StorageNotFound("recipes_template");
        }
        tables.templates.set(row.id, { ...row });
      }),
    getTemplatePart: (id) => Promise.resolve(copyOrNull(tables.templateParts.get(id))),
    listTemplateParts: (templateId) =>
      Promise.resolve(rowsOf(tables.templateParts, (row) => templateId === null || row.template_id === templateId).sort((a, b) => a.position - b.position)),
    listTemplateRows: (templateId) =>
      Promise.resolve(rowsOf(tables.templateRows, (row) => templateId === null || isPartOf(row.part_id, templateId)).sort((a, b) => a.position - b.position)),
    listTemplateChoices: (templateId) => Promise.resolve(rowsOf(tables.templateChoices, (row) => templateId === null || isPartOf(row.part_id, templateId))),
    replaceTemplateParts: (templateId, parts, rows, choices) =>
      done(() => {
        // Choices first: which template one belongs to is read from its part.
        for (const [key, row] of tables.templateChoices) {
          if (isPartOf(row.part_id, templateId)) {
            tables.templateChoices.delete(key);
          }
        }
        for (const [key, row] of tables.templateRows) {
          if (isPartOf(row.part_id, templateId)) {
            tables.templateRows.delete(key);
          }
        }
        for (const [key, row] of tables.templateParts) {
          if (row.template_id === templateId) {
            tables.templateParts.delete(key);
          }
        }
        for (const row of parts) {
          if (tables.templateParts.has(row.id)) {
            throw new StorageConflict("recipes_template_part");
          }
          tables.templateParts.set(row.id, { ...row });
        }
        for (const row of rows) {
          const key = `${row.part_id} ${row.food_id}`;
          if (tables.templateRows.has(key)) {
            throw new StorageConflict("recipes_template_row");
          }
          tables.templateRows.set(key, { ...row });
        }
        for (const row of choices) {
          const key = `${row.part_id} ${row.food_id}`;
          if (tables.templateChoices.has(key)) {
            throw new StorageConflict("recipes_template_choice");
          }
          tables.templateChoices.set(key, { ...row });
        }
      }),

    getCook: (id) => Promise.resolve(copyOrNull(tables.cooks.get(id))),
    listCooks: (recipeId) => Promise.resolve(rowsOf(tables.cooks, (row) => recipeId === null || row.recipe_id === recipeId)),
    insertCook: (row) =>
      done(() => {
        if (tables.cooks.has(row.id)) {
          throw new StorageConflict("recipes_cook");
        }
        tables.cooks.set(row.id, { ...row });
      }),
    updateCook: (row) =>
      done(() => {
        if (!tables.cooks.has(row.id)) {
          throw new StorageNotFound("recipes_cook");
        }
        tables.cooks.set(row.id, { ...row });
      }),

    insertEvent: (row) =>
      done(() => {
        if (tables.events.has(row.id)) {
          throw new StorageConflict("recipes_event");
        }
        tables.events.set(row.id, copyEvent(row));
      }),
    listEvents: (after, limit) =>
      Promise.resolve(
        Array.from(tables.events.values())
          .filter((row) => after === null || row.id > after)
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, limit)
          .map(copyEvent),
      ),
    deleteEventsBefore: (cutoff) => {
      let deleted = 0;
      for (const [key, row] of tables.events) {
        if (timestampToMillis(row.occurred_at) < timestampToMillis(cutoff)) {
          tables.events.delete(key);
          deleted += 1;
        }
      }
      return Promise.resolve(deleted);
    },
  };
}

/** A new, empty in-memory storage. */
export function createMemoryStorage(): RecipesStorage {
  let tables: Tables = { recipes: new Map(), steps: new Map(), ingredients: new Map(), templates: new Map(), templateParts: new Map(), templateRows: new Map(), templateChoices: new Map(), cooks: new Map(), events: new Map() };
  // Transactions queue up, so two calls never interleave their reads and writes.
  let queue: Promise<unknown> = Promise.resolve();

  return {
    transaction<Result>(work: (tx: RecipesTransaction) => Promise<Result>): Promise<Result> {
      const run = async (): Promise<Result> => {
        const working: Tables = {
          recipes: copyTable(tables.recipes),
          steps: copyTable(tables.steps),
          ingredients: copyTable(tables.ingredients),
          templates: copyTable(tables.templates),
          templateParts: copyTable(tables.templateParts),
          templateRows: copyTable(tables.templateRows),
          templateChoices: copyTable(tables.templateChoices),
          cooks: copyTable(tables.cooks),
          events: new Map(Array.from(tables.events, ([key, row]) => [key, copyEvent(row)])),
        };
        const result = await work(transactionOver(working));
        tables = working; // only reached if `work` didn't throw
        return result;
      };
      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
