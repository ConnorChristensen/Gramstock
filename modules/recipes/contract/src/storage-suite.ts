// The storage test suite every recipes adapter must pass (ERD section 2). It is a list of named tests that need no
// test framework, so any runner can register them:
//   for (const t of storageTests(() => makeAdapter())) test(t.name, t.run);
// `create` must return an empty storage each time it is called. Failures throw `SuiteFailure`.
import { gram } from "@gramstock/shared/amounts/gram";
import { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import { CookId, EventId, FoodId, newId, RecipeId, RecipeIngredientId, RecipeStepId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { AmountEach, IngredientNote, RecipeName, StepText, TemplateName, TemplatePartName, TimerName } from "./records.ts";
import type { CookRecord, IngredientRecord, RecipeRecord, StepRecord, TemplateChoiceRecord, TemplatePartRecord, TemplateRecord, TemplateRowRecord } from "./records.ts";
import { StorageConflict, StorageNotFound } from "./storage.ts";
import type { RecipesStorage } from "./storage.ts";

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

function recipe(name: string): RecipeRecord {
  return {
    id: newId(RecipeId),
    output_food_id: newId(FoodId),
    from_template_id: null,
    of_meal: false,
    type: null,
    name: RecipeName.parse(name),
    no_cooking: false,
    finished_weight_g: null,
    finished_weight_set_at: null,
    original_ingredients: null,
    original_steps: null,
    unconverted: false,
    original_text: null,
    original_url: null,
    unverified: false,
    archived_at: null,
    created_at: T1,
    updated_at: T1,
  };
}

function step(of: RecipeRecord, position: number): StepRecord {
  return { id: newId(RecipeStepId), recipe_id: of.id, position, text: StepText.parse(`Test step ${String(position)}`), original_text: null, timers: [], created_at: T1, updated_at: T1 };
}

function ingredient(of: StepRecord, position: number): IngredientRecord {
  return { id: newId(RecipeIngredientId), recipe_id: of.recipe_id, step_id: of.id, position, food_id: newId(FoodId), amount: gram.of(1.001), optional: false, note: null, original_text: null, original_amount: null, original_unit: null, created_at: T1, updated_at: T1 };
}

function template(name: string): TemplateRecord {
  return { id: newId(RecipeTemplateId), name: TemplateName.parse(name), type: null, archived_at: null, created_at: T1, updated_at: T1 };
}

function part(of: TemplateRecord, position: number): TemplatePartRecord {
  return { id: newId(RecipeTemplatePartId), template_id: of.id, position, name: null, min_count: 1, max_count: 1, instructions: null, created_at: T1, updated_at: T1 };
}

function templateRow(of: TemplatePartRecord, position: number): TemplateRowRecord {
  return { part_id: of.id, food_id: newId(FoodId), position, amount_each: AmountEach.parse(80), created_at: T1, updated_at: T1 };
}

function tick(of: TemplateRowRecord): TemplateChoiceRecord {
  return { part_id: of.part_id, food_id: newId(FoodId), row_food_id: of.food_id, created_at: T1, updated_at: T1 };
}

function eventOf(at: Timestamp): EventRecord {
  return { id: newId(EventId), type: "recipes.recipe.changed", subject: newId(RecipeId), data: {}, occurred_at: at };
}

/** The tests, in the order they should be reported. */
export function storageTests(create: () => RecipesStorage): StorageTest[] {
  const tests: StorageTest[] = [];
  const add = (name: string, run: (storage: RecipesStorage) => Promise<void>): void => {
    tests.push({ name, run: () => run(create()) });
  };

  add("a recipe is read back by its ID and its dish, and updated", async (storage) => {
    const row = recipe("Test Chili");
    await storage.transaction((tx) => tx.insertRecipe(row));
    expectData(await storage.transaction((tx) => tx.getRecipe(row.id)), row, "getRecipe");
    expectData(await storage.transaction((tx) => tx.getRecipeByOutput(row.output_food_id)), row, "getRecipeByOutput");
    expectData(await storage.transaction((tx) => tx.getRecipe(newId(RecipeId))), null, "unknown recipe");
    expectData(await storage.transaction((tx) => tx.getRecipeByOutput(newId(FoodId))), null, "unknown dish");
    const changed = { ...row, no_cooking: true, finished_weight_g: gram.of(1500.5), finished_weight_set_at: T2, archived_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updateRecipe(changed));
    expectData(await storage.transaction((tx) => tx.listRecipes()), [changed], "listRecipes after update");
  });

  add("a pasted recipe keeps its text byte for byte, and a line without a food or an amount (E9a)", async (storage) => {
    const row = { ...recipe("Test Pasted"), original_ingredients: "½ cup Test flour\r\n\t🍌 Test fruit \r\n", original_steps: "Mix.\r\n\r\nBake at 350°F.", unconverted: true };
    const first = { ...step(row, 0), original_text: "Mix.", timers: [{ name: TimerName.parse("Test rest"), seconds: 90 }] };
    const line = { ...ingredient(first, 0), food_id: null, amount: null, original_text: "½ cup Test flour" };
    await storage.transaction(async (tx) => {
      await tx.insertRecipe(row);
      await tx.replaceContents(row.id, [first], [line]);
    });
    expectData(await storage.transaction((tx) => tx.getRecipe(row.id)), row, "the recipe");
    expectData(await storage.transaction((tx) => tx.listSteps(row.id)), [first], "its step");
    expectData(await storage.transaction((tx) => tx.listIngredients(row.id)), [line], "its line");
  });

  add("a recipe made from a template says which (F14)", async (storage) => {
    const bowl = template("Test Rice Bowl");
    const row = { ...recipe("Test Rice Bowl"), from_template_id: bowl.id };
    await storage.transaction(async (tx) => {
      await tx.insertTemplate(bowl);
      await tx.insertRecipe(row);
    });
    expectData(await storage.transaction((tx) => tx.listRecipes()), [row], "the recipe with its template");
  });

  add("a second recipe with the same ID or dish is a conflict, and an update of a missing one is refused", async (storage) => {
    const row = recipe("Test Chili");
    await storage.transaction((tx) => tx.insertRecipe(row));
    await expectThrows(() => storage.transaction((tx) => tx.insertRecipe({ ...recipe("Test Other"), id: row.id })), StorageConflict, "same ID");
    await expectThrows(() => storage.transaction((tx) => tx.insertRecipe({ ...recipe("Test Other"), output_food_id: row.output_food_id })), StorageConflict, "same dish");
    await expectThrows(() => storage.transaction((tx) => tx.updateRecipe(recipe("Test Missing"))), StorageNotFound, "missing");
  });

  add("steps and ingredients are replaced whole, one recipe at a time", async (storage) => {
    const [chili, soup] = [recipe("Test Chili"), recipe("Test Soup")];
    const [second, first, other] = [step(chili, 1), step(chili, 0), step(soup, 0)];
    const chiliRows = [{ ...ingredient(first, 0), note: IngredientNote.parse("finely chopped"), optional: true }, ingredient(second, 0)];
    const soupRow = ingredient(other, 0);
    await storage.transaction(async (tx) => {
      await tx.insertRecipe(chili);
      await tx.insertRecipe(soup);
      await tx.replaceContents(chili.id, [second, first], chiliRows);
      await tx.replaceContents(soup.id, [other], [soupRow]);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listSteps(chili.id), [first, second], "steps by position");
      expectData((await tx.listIngredients(chili.id)).map((row) => row.id).sort(), chiliRows.map((row) => row.id).sort(), "ingredients");
      expectData(await tx.getStep(first.id), first, "getStep");
      expectData(await tx.getIngredient(chiliRows[0]?.id ?? newId(RecipeIngredientId)), chiliRows[0], "getIngredient");
      check((await tx.listAllIngredients()).length === 3, "all ingredients");
    });
    const only = step(chili, 0);
    await storage.transaction((tx) => tx.replaceContents(chili.id, [only], []));
    await storage.transaction(async (tx) => {
      expectData(await tx.listSteps(chili.id), [only], "replaced steps");
      expectData(await tx.listIngredients(chili.id), [], "replaced ingredients");
      expectData(await tx.getStep(first.id), null, "a removed step is gone");
      expectData(await tx.listAllIngredients(), [soupRow], "the other recipe is untouched");
    });
  });

  add("a failed transaction leaves nothing behind", async (storage) => {
    const row = recipe("Test Chili");
    await expectThrows(
      () =>
        storage.transaction(async (tx) => {
          await tx.insertRecipe(row);
          await tx.insertEvent(eventOf(T1));
          throw new StorageNotFound("on purpose");
        }),
      StorageNotFound,
      "the error is passed on",
    );
    await storage.transaction(async (tx) => {
      expectData(await tx.listRecipes(), [], "no recipe");
      expectData(await tx.listEvents(null, 10), [], "no event");
    });
  });

  add("a template is read back and updated; the same ID twice is a conflict, and an update of a missing one is refused", async (storage) => {
    const row = template("Test Rice Bowl");
    await storage.transaction((tx) => tx.insertTemplate(row));
    expectData(await storage.transaction((tx) => tx.getTemplate(row.id)), row, "getTemplate");
    expectData(await storage.transaction((tx) => tx.getTemplate(newId(RecipeTemplateId))), null, "unknown template");
    await expectThrows(() => storage.transaction((tx) => tx.insertTemplate({ ...template("Test Other"), id: row.id })), StorageConflict, "same ID");
    await expectThrows(() => storage.transaction((tx) => tx.updateTemplate(template("Test Missing"))), StorageNotFound, "missing");
    const changed = { ...row, name: TemplateName.parse("Test Bowl"), archived_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updateTemplate(changed));
    expectData(await storage.transaction((tx) => tx.listTemplates()), [changed], "listTemplates after update");
  });

  add("a template's parts, rows and ticks are replaced whole, one template at a time", async (storage) => {
    const [bowl, salad] = [template("Test Rice Bowl"), template("Test Salad")];
    const garnish: TemplatePartRecord = { ...part(bowl, 1), name: TemplatePartName.parse("Garnish"), max_count: 2, instructions: StepText.parse("Sprinkle over") };
    const [rice, leaves] = [part(bowl, 0), part(salad, 0)];
    // The same food may be in several parts.
    const riceRow = templateRow(rice, 0);
    const garnishRows = [templateRow(garnish, 0), { ...templateRow(garnish, 1), food_id: riceRow.food_id, amount_each: AmountEach.parse(5) }];
    const leavesRow = templateRow(leaves, 0);
    const riceTick = tick(riceRow);
    const leavesTick = tick(leavesRow);
    const byKey = <Row extends { part_id: string; food_id: string }>(rows: readonly Row[]) => [...rows].sort((a, b) => (`${a.part_id}${a.food_id}` < `${b.part_id}${b.food_id}` ? -1 : 1));
    await storage.transaction(async (tx) => {
      await tx.insertTemplate(bowl);
      await tx.insertTemplate(salad);
      await tx.replaceTemplateParts(bowl.id, [garnish, rice], [...garnishRows.toReversed(), riceRow], [riceTick]);
      await tx.replaceTemplateParts(salad.id, [leaves], [leavesRow], [leavesTick]);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.listTemplateParts(bowl.id), [rice, garnish], "parts by position");
      expectData((await tx.listTemplateRows(bowl.id)).filter((row) => row.part_id === garnish.id), garnishRows, "rows by position");
      expectData(byKey(await tx.listTemplateChoices(bowl.id)), [riceTick], "ticks");
      expectData(await tx.getTemplatePart(garnish.id), garnish, "getTemplatePart");
      check((await tx.listTemplateParts(null)).length === 3, "all parts");
      check((await tx.listTemplateRows(null)).length === 4, "all rows");
      check((await tx.listTemplateChoices(null)).length === 2, "all ticks");
    });
    const only = part(bowl, 0);
    await storage.transaction((tx) => tx.replaceTemplateParts(bowl.id, [only], [templateRow(only, 0)], []));
    await storage.transaction(async (tx) => {
      expectData(await tx.listTemplateParts(bowl.id), [only], "replaced parts");
      check((await tx.listTemplateRows(bowl.id)).length === 1, "replaced rows");
      check((await tx.listTemplateChoices(bowl.id)).length === 0, "replaced ticks");
      expectData(await tx.getTemplatePart(garnish.id), null, "a removed part is gone");
      expectData(await tx.listTemplateChoices(salad.id), [leavesTick], "the other template is untouched");
    });
    await expectThrows(() => storage.transaction((tx) => tx.replaceTemplateParts(salad.id, [leaves], [leavesRow], [leavesTick, leavesTick])), Error, "a food ticked twice in a part");
    expectData(await storage.transaction((tx) => tx.listTemplateChoices(salad.id)), [leavesTick], "a failed replacement changes nothing");
  });

  add("cooks are read by ID and by recipe, and updated", async (storage) => {
    const [chili, soup] = [recipe("Test Chili"), recipe("Test Soup")];
    const cook = (of: RecipeRecord): CookRecord => ({ id: newId(CookId), recipe_id: of.id, cooked_at: T1, person_id: null, batch_g: gram.of(1500.5), undone_at: null, created_at: T1, updated_at: T1 });
    const [first, second] = [cook(chili), cook(soup)];
    await storage.transaction(async (tx) => {
      await tx.insertRecipe(chili);
      await tx.insertRecipe(soup);
      await tx.insertCook(first);
      await tx.insertCook(second);
    });
    await storage.transaction(async (tx) => {
      expectData(await tx.getCook(first.id), first, "getCook");
      expectData(await tx.getCook(newId(CookId)), null, "unknown cook");
      expectData(await tx.listCooks(chili.id), [first], "cooks of a recipe");
      check((await tx.listCooks(null)).length === 2, "all cooks");
    });
    await expectThrows(() => storage.transaction((tx) => tx.insertCook(first)), StorageConflict, "same cook ID");
    await expectThrows(() => storage.transaction((tx) => tx.updateCook(cook(chili))), StorageNotFound, "missing cook");
    const undone = { ...first, undone_at: T2, updated_at: T2 };
    await storage.transaction((tx) => tx.updateCook(undone));
    expectData(await storage.transaction((tx) => tx.getCook(first.id)), undone, "updated cook");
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
