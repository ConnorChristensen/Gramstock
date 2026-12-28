// The recipes storage port (ERD section 2): the reads and writes the module needs, in its own terms. An adapter
// implements it for one database and must pass the storage test suite (`storage-suite.ts`). Everything goes
// through `transaction`, so saving a recipe with its steps and ingredients is all or nothing.
// Rules every adapter follows: an `insert` of a row that exists (same key, or a second recipe for one dish)
// throws `StorageConflict`; an `update` of a missing row throws `StorageNotFound`; rows returned are copies.
import type { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { CookId, EventId, FoodId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import type { CookRecord, IngredientRecord, RecipeRecord, StepRecord, TemplateChoiceRecord, TemplatePartRecord, TemplateRecord, TemplateRowRecord } from "./records.ts";

/** An insert would duplicate a key. */
export class StorageConflict extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`conflict in ${table}`);
    this.table = table;
    this.name = "StorageConflict";
  }
}

/** An update named a row that doesn't exist. */
export class StorageNotFound extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`not found in ${table}`);
    this.table = table;
    this.name = "StorageNotFound";
  }
}

export interface RecipesTransaction {
  getRecipe(id: RecipeId): Promise<RecipeRecord | null>;
  getRecipeByOutput(foodId: FoodId): Promise<RecipeRecord | null>;
  /** Every recipe, archived ones included, in no particular order. */
  listRecipes(): Promise<RecipeRecord[]>;
  insertRecipe(row: RecipeRecord): Promise<void>;
  updateRecipe(row: RecipeRecord): Promise<void>;

  getStep(id: RecipeStepId): Promise<StepRecord | null>;
  getIngredient(id: RecipeIngredientId): Promise<IngredientRecord | null>;
  /** A recipe's steps, by position. */
  listSteps(recipeId: RecipeId): Promise<StepRecord[]>;
  /** A recipe's ingredients, in no particular order. */
  listIngredients(recipeId: RecipeId): Promise<IngredientRecord[]>;
  /** Every recipe's ingredients, in no particular order. */
  listAllIngredients(): Promise<IngredientRecord[]>;
  /** Replaces all of a recipe's steps and ingredients with these. */
  replaceContents(recipeId: RecipeId, steps: readonly StepRecord[], ingredients: readonly IngredientRecord[]): Promise<void>;

  getTemplate(id: RecipeTemplateId): Promise<TemplateRecord | null>;
  /** Every template, archived ones included, in no particular order. */
  listTemplates(): Promise<TemplateRecord[]>;
  insertTemplate(row: TemplateRecord): Promise<void>;
  updateTemplate(row: TemplateRecord): Promise<void>;
  getTemplatePart(id: RecipeTemplatePartId): Promise<TemplatePartRecord | null>;
  /** The parts of one template, or of all for null, by position. */
  listTemplateParts(templateId: RecipeTemplateId | null): Promise<TemplatePartRecord[]>;
  /** The rows of one template's parts, or of all for null, by position within each part. */
  listTemplateRows(templateId: RecipeTemplateId | null): Promise<TemplateRowRecord[]>;
  /** The choices of one template's parts, or of all for null, in no particular order. */
  listTemplateChoices(templateId: RecipeTemplateId | null): Promise<TemplateChoiceRecord[]>;
  /** Replaces all of a template's parts, their rows and their choices with these. */
  replaceTemplateParts(templateId: RecipeTemplateId, parts: readonly TemplatePartRecord[], rows: readonly TemplateRowRecord[], choices: readonly TemplateChoiceRecord[]): Promise<void>;

  getCook(id: CookId): Promise<CookRecord | null>;
  /** Cooks, undone ones included, of one recipe or of all for null, in no particular order. */
  listCooks(recipeId: RecipeId | null): Promise<CookRecord[]>;
  insertCook(row: CookRecord): Promise<void>;
  updateCook(row: CookRecord): Promise<void>;

  /** Saves an event with the change that caused it (ERD section 12). */
  insertEvent(row: EventRecord): Promise<void>;
  /** The events after `after` (all of them if null), oldest first, at most `limit`. */
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`; returns how many. */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface RecipesStorage {
  /** Runs `work` as one transaction. If it throws, nothing it wrote is kept and the error is passed on. */
  transaction<Result>(work: (tx: RecipesTransaction) => Promise<Result>): Promise<Result>;
}
