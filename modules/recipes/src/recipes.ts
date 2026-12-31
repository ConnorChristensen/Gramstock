// The recipes module's rules (docs/features/e-recipes-and-nutrition): recipes saved whole, their dish kept in the
// food list, loops refused, the finished weight and scaling. It talks to storage only through the storage port
// and to the catalog only through the catalog port.
// Every operation takes the request context (ERD section 12): `recipes:read` or `recipes:write`, and the catalog
// checks its own. Every write is repeat-safe (ERD rule 6.8) and saves its event with the change (rule 6.11).
// A save spans two modules: the dish is made or renamed in the catalog first, then the recipe is written. Both
// are repeat-safe, so sending the save again finishes one that failed in between.
import {
  CheckMealsInput, CheckStockInput,
  ConvertRecipeInput,
  CookIdInput,
  CookRequest,
  CreateRecipeInput,
  OutputFoodInput,
  PlanCookInput, PlanMealInput,
  RecipeIdInput,
  RecordCookInput,
  ScaleRecipeInput,
  UpdateRecipeInput,
} from "@gramstock/recipes-contract/inputs";
import type { CookTakes, LineStock, LoopLink, RecipeView, UpdateRecipeCommand } from "@gramstock/recipes-contract/inputs";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import type { CookRecord, IngredientRecord, RecipeRecord, StepRecord } from "@gramstock/recipes-contract/records";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import type { AvailableManyInput, AvailableView } from "@gramstock/stock-contract/inputs";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import type { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { AmountError, MAX_AMOUNT, toNumber } from "@gramstock/shared/amounts/shared";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import type { CookId, FoodId, PackageId, RecipeId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { createSerializer } from "@gramstock/shared/serializer";
import { foodsById, viaCatalog } from "./catalog-access.ts";
import { cookStockPlan, leftoverPlan, reliesOnNothingOld } from "./cook-plan.ts";
import { rowsOf, rowViews, usedLines } from "./cook-lines.ts";
import { checkBatch } from "./cookable.ts";
import { unfilledParts } from "./cookable-template.ts";
import type { Batch } from "./cookable.ts";
import { createBowls } from "./bowls.ts";
import { createImports } from "./import.ts";
import { readLines } from "./paste/lines.ts";
import { createMealRecipes } from "./meal-recipes.ts";
import { dishesOf, isMealRecipe, mealsOf, recipesFor, scaledTo, wantedMeals } from "./dishes.ts";
import type { StandingRecipe } from "./dishes.ts";
import { checkInOrder } from "./meals.ts";
import { eventOf, publish } from "./events.ts";
import { loopFrom, loopThrough, usesOf } from "./loops.ts";
import type { Uses } from "./loops.ts";
import { giveLeftovers, viaStock } from "./stock-access.ts";
import { createTemplates, allowedIn, partsToFill, standingTemplates } from "./templates.ts";
import { fail, nextVersion, parseInput, positiveAmount, positiveGrams, requirePermission } from "./support.ts";
import { isUsable, usableLines } from "./usable.ts";
import type { UsableLine, UsableRow } from "./usable.ts";
import { finishedWeightOf, ingredientSum } from "./weight.ts";

export interface RecipesOptions {
  readonly storage: RecipesStorage;
  readonly catalog: CatalogForRecipes;
  /** Without it there is no "cookable now" (E8). */
  readonly stock?: StockForRecipes;
  /** The clock; tests pass a fixed one. */
  readonly now?: () => Timestamp;
}

/** The recipes module, plus what only the host calls: the retention of events (ERD section 12, rule 7). */
export interface RecipesModule extends Recipes {
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

/** A recipe with what belongs to it, the ingredients in step order (E1). */
interface Contents {
  readonly recipe: RecipeRecord;
  readonly steps: readonly StepRecord[];
  readonly ingredients: readonly IngredientRecord[];
}

/** The newest cook that hasn't been undone (F8a). */
function lastCookOf(cooks: readonly CookRecord[]): CookRecord | null {
  const stood = cooks.filter((cook) => cook.undone_at === null).sort((a, b) => (a.cooked_at < b.cooked_at || (a.cooked_at === b.cooked_at && a.id < b.id) ? -1 : 1));
  return stood.at(-1) ?? null;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

function inStepOrder(steps: readonly StepRecord[], ingredients: readonly IngredientRecord[]): IngredientRecord[] {
  const place = new Map(steps.map((step) => [step.id, step.position]));
  return [...ingredients].sort((a, b) => (place.get(a.step_id) ?? 0) - (place.get(b.step_id) ?? 0) || a.position - b.position);
}

function gramsFromZero(value: number, field: string): number {
  return value === 0 ? 0 : positiveGrams(value, field);
}

/** What the person typed, as text, to tell whether a repeated or unchanged save would change anything. */
function typed(contents: Contents): string {
  const { recipe, steps, ingredients } = contents;
  return JSON.stringify([
    recipe.name,
    recipe.type,
    recipe.no_cooking,
    recipe.finished_weight_g,
    recipe.original_text,
    recipe.original_url,
    steps.map((step) => [step.id, step.text, step.original_text, step.timers.map((timer) => [timer.name, timer.seconds])]),
    ingredients.map((row) => [row.id, row.step_id, row.food_id, row.amount, row.optional, row.note, row.original_text, row.original_amount, row.original_unit]),
  ]);
}

/** The rules on a save that need no other module: steps, IDs and the finished weight. Returns that weight. */
function checkShape(input: Pick<UpdateRecipeCommand, "steps" | "ingredients" | "no_cooking" | "finished_weight_g">): Grams | null {
  if (input.steps.length === 0) {
    return fail({ code: "no_steps" });
  }
  for (const list of ["steps", "ingredients"] as const) {
    const seen = new Set<string>();
    for (const [index, row] of input[list].entries()) {
      if (seen.has(row.id)) {
        fail({ code: "invalid_input", field: `${list}.${String(index)}.id`, reason: "duplicate_id" });
      }
      seen.add(row.id);
    }
  }
  const steps = new Set(input.steps.map((step) => step.id));
  for (const ingredient of input.ingredients) {
    if (!steps.has(ingredient.step_id)) {
      fail({ code: "unknown_step", ingredient_id: ingredient.id, step_id: ingredient.step_id });
    }
  }
  if (input.finished_weight_g === null) {
    return null;
  }
  if (input.no_cooking) {
    return fail({ code: "no_cooking_has_no_finished_weight" });
  }
  return positiveGrams(input.finished_weight_g, "finished_weight_g");
}

/** Which packages stock counts: by their date, and without the ones the person won't use. */
type Counting = Pick<AvailableManyInput, "dates" | "without">;

/** E8: an expired package doesn't make a recipe cookable; an overdue one does. */
const COOKABLE: Counting = { dates: "not_expired" };

export function createRecipes(options: RecipesOptions): RecipesModule {
  const { storage, catalog, stock } = options;
  const now = options.now ?? systemNow;
  // Saves run one at a time: each checks names, IDs and loops across two modules before it writes.
  const oneSave = createSerializer();

  /** The foods with these IDs. One that the catalog doesn't know is left out. */
  function foodsOf(context: RequestContext, ids: readonly FoodId[]): Promise<Map<FoodId, FoodView>> {
    return foodsById(catalog, context, ids);
  }

  /** Who uses whom among the recipes not deleted, with `proposed` standing in for its stored self. */
  async function graph(context: RequestContext, proposed?: Contents): Promise<Uses> {
    const stored = await storage.transaction(async (tx) => ({ recipes: await tx.listRecipes(), ingredients: await tx.listAllIngredients() }));
    const recipes = stored.recipes.filter((recipe) => recipe.archived_at === null && recipe.id !== proposed?.recipe.id);
    const foods = new Map<RecipeId, FoodId[]>(recipes.map((recipe) => [recipe.id, []]));
    for (const ingredient of stored.ingredients) {
      if (ingredient.food_id !== null) {
        foods.get(ingredient.recipe_id)?.push(ingredient.food_id);
      }
    }
    if (proposed !== undefined) {
      recipes.push(proposed.recipe);
      foods.set(proposed.recipe.id, proposed.ingredients.flatMap((ingredient) => ingredient.food_id ?? []));
    }
    const inside = new Map<FoodId, FoodId[]>();
    for (const view of (await foodsOf(context, Array.from(foods.values()).flat())).values()) {
      if (view.kind === "category") {
        const members = await viaCatalog(() => catalog.descendants(context, { id: view.food.id }));
        inside.set(view.food.id, members.map((member) => member.food.id));
      }
    }
    return usesOf(foods, new Map(recipes.map((recipe) => [recipe.output_food_id, recipe.id])), inside);
  }

  async function contentsOf(id: RecipeId): Promise<Contents | null> {
    return storage.transaction(async (tx) => {
      const recipe = await tx.getRecipe(id);
      if (recipe === null) {
        return null;
      }
      const steps = await tx.listSteps(id);
      return { recipe, steps, ingredients: inStepOrder(steps, await tx.listIngredients(id)) };
    });
  }

  async function requireContents(id: RecipeId): Promise<Contents> {
    return (await contentsOf(id)) ?? fail({ code: "recipe_not_found", recipe_id: id });
  }

  /** Every recipe that isn't deleted, with its ingredients in step order. */
  function standing(): Promise<StandingRecipe[]> {
    return storage.transaction(async (tx) => {
      const rows = [];
      for (const recipe of await tx.listRecipes()) {
        if (recipe.archived_at === null) {
          const steps = await tx.listSteps(recipe.id);
          const stored = inStepOrder(steps, await tx.listIngredients(recipe.id));
          rows.push({ recipe, rows: stored, ingredients: usableLines(recipe, stored) });
        }
      }
      return rows;
    });
  }

  /** E8: the dishes that can be made, by their food, and what stock has of every food any recipe uses (and of `also`). */
  async function kitchen(context: RequestContext, source: StockForRecipes, recipes: readonly StandingRecipe[], counting: Counting, also: readonly FoodId[] = []) {
    const foods = [...new Set([...recipes.flatMap((row) => row.ingredients.map((ingredient) => ingredient.food_id)), ...also])];
    const views = await viaStock(() => source.availableMany(context, { food_ids: foods, ...counting }));
    return { dishes: dishesOf(recipes), stock: new Map<FoodId, AvailableView>(views.map((view) => [view.food_id, view])) };
  }

  /** What one ingredient line says about stock. */
  function lineStock(line: UsableRow, batch: Batch, stock: ReadonlyMap<FoodId, AvailableView>): LineStock {
    const view = stock.get(line.food_id);
    if (view === undefined || view.status === "not_stocked") {
      return { status: "not_stocked", ingredient_id: line.id };
    }
    // An optional line isn't counted, so it is only held against what there is of its food.
    const need = line.optional ? line.amount : (batch.need.get(line.food_id) ?? 0);
    const have = line.optional ? Math.min(view.amount, need) : (batch.have.get(line.food_id) ?? 0);
    const missing = line.optional ? undefined : batch.made.get(line.food_id);
    if (need > MAX_AMOUNT * 1000) {
      return fail({ code: "invalid_amount", field: "target_g", reason: "amount_too_large" });
    }
    return {
      status: "stocked",
      ingredient_id: line.id,
      in_stock: view.amount,
      frozen: Millilitres.parse(view.holdings.reduce((sum, holding) => sum + holding.frozen, 0)),
      need: Millilitres.parse(need),
      have: Millilitres.parse(have),
      made_from: missing === undefined ? null : { missing: [...missing] },
    };
  }

  function viewOf(contents: Contents, loop: LoopLink[] | null, lastCook: CookRecord | null): RecipeView {
    return {
      recipe: contents.recipe,
      steps: [...contents.steps],
      ingredients: [...contents.ingredients],
      finished: finishedWeightOf(contents.recipe, usableLines(contents.recipe, contents.ingredients)),
      loop,
      last_cook: lastCook,
      stated: contents.ingredients.flatMap((row) => {
        const [line] = isUsable(row) || row.original_text === null ? [] : readLines(row.original_text);
        return line?.kind === "ingredient" && line.stated !== null ? [{ ingredient_id: row.id, ...line.stated }] : [];
      }),
    };
  }

  async function read(context: RequestContext, id: RecipeId): Promise<RecipeView> {
    const contents = await requireContents(id);
    const cooks = await storage.transaction((tx) => tx.listCooks(id));
    return viewOf(contents, loopFrom(await graph(context), id), lastCookOf(cooks));
  }

  async function requireCook(id: CookId): Promise<CookRecord> {
    return (await storage.transaction((tx) => tx.getCook(id))) ?? fail({ code: "cook_not_found", cook_id: id });
  }

  /** E9a: refused with the lines that hold it back. */
  function notConverted(contents: Contents | RecipeView): never {
    return fail({ code: "not_converted", recipe_id: contents.recipe.id, ingredient_ids: contents.ingredients.filter((row) => !isUsable(row)).map((row) => row.id) });
  }

  /** A recipe that can be cooked: not deleted, converted (E9a) and in no loop (E5). */
  async function readCookable(context: RequestContext, id: RecipeId): Promise<RecipeView> {
    const view = await read(context, id);
    if (view.recipe.archived_at !== null) {
      return fail({ code: "recipe_archived", recipe_id: id });
    }
    if (view.recipe.unconverted) {
      return notConverted(view);
    }
    return view.loop === null ? view : fail({ code: "recipe_loop", path: view.loop });
  }

  /** The dishes and stock a batch of one recipe can draw on. */
  async function kitchenFor(context: RequestContext, source: StockForRecipes, recipe: RecipeRecord | null, ingredients: UsableRow[], counting: Counting, also: readonly FoodId[] = []) {
    const others = (await standing()).filter((row) => row.recipe.id !== recipe?.id && !isMealRecipe(row.recipe));
    return kitchen(context, source, recipe === null ? others : [...others, { recipe, rows: ingredients, ingredients }], counting, also);
  }

  /** What cooking these lines would take, the batch's `ingredients` being what the recipe's own dish is made of. */
  async function stockPlanFor(context: RequestContext, source: StockForRecipes, recipe: RecipeRecord | null, ingredients: UsableRow[], lines: readonly UsableLine[], without: PackageId[]) {
    const also = lines.map((line) => line.food_id);
    const planned = async (dates: "in_date" | "any") => {
      const around = await kitchenFor(context, source, recipe, ingredients, { dates, without }, also);
      return cookStockPlan(context, source, around, recipe, lines, without, now());
    };
    // D7a: a dish past its date is made afresh if it can be; it is used only when the batch can't do without.
    const fresh = await planned("in_date");
    return reliesOnNothingOld(fresh) ? fresh : await planned("any");
  }

  async function viewsOf(context: RequestContext, source: StockForRecipes, foods: readonly FoodId[], without: PackageId[]) {
    const views = await viaStock(() => source.availableMany(context, { food_ids: [...new Set(foods)], without }));
    return new Map(views.map((found) => [found.food_id, found]));
  }

  const heldOf = (views: Awaited<ReturnType<typeof viewsOf>>) => [...views.values()].flatMap((found) => (found.status === "stocked" ? [{ food_id: found.food_id, amount: found.amount, packages: found.packages }] : []));

  /** The recipe's amounts for a batch of `target` grams, or its own. */
  function batchOf(view: RecipeView, target: number | null): { target: Grams | null; ingredients: UsableRow[] } {
    const ingredients = usableLines(view.recipe, view.ingredients);
    if (target === null) {
      return { target: null, ingredients };
    }
    const grams = positiveGrams(target, "target_g");
    const finished = view.finished.weight_g;
    return finished === null ? fail({ code: "no_finished_weight", recipe_id: view.recipe.id }) : { target: grams, ingredients: scaledTo(ingredients, grams, finished) };
  }

  /**
   * The rows a save asks for. Every ingredient's food must exist and be in the food list. Only the lines in
   * `unfinished` may lack an amount, or a food and an amount (E9a).
   */
  async function rowsFor(
    context: RequestContext,
    input: Pick<UpdateRecipeCommand, "id" | "steps" | "ingredients">,
    dish: FoodId,
    stamp: Timestamp,
    unfinished: ReadonlySet<string> = new Set(),
  ): Promise<{ steps: StepRecord[]; ingredients: IngredientRecord[] }> {
    // The dish of a new recipe isn't in the catalog yet, so using itself has to be caught by its ID.
    if (input.ingredients.some((ingredient) => ingredient.food_id === dish)) {
      return fail({ code: "recipe_loop", path: [{ recipe_id: input.id, food_id: dish }] });
    }
    const foods = await foodsOf(context, input.ingredients.flatMap((ingredient) => ingredient.food_id ?? []));
    const times = { created_at: stamp, updated_at: stamp };
    const steps = input.steps.map((step, position) => ({ id: step.id, recipe_id: input.id, position, text: step.text, original_text: null, timers: step.timers, ...times }));
    const inStep = new Map<string, number>();
    const ingredients = input.ingredients.map((ingredient, index): IngredientRecord => {
      const field = `ingredients.${String(index)}`;
      const view = ingredient.food_id === null ? null : (foods.get(ingredient.food_id) ?? fail({ code: "food_not_found", food_id: ingredient.food_id }));
      if (view !== null && view.food.archived_at !== null) {
        return fail({ code: "food_archived", food_id: view.food.id });
      }
      if ((view === null || ingredient.amount === null) && !unfinished.has(ingredient.id)) {
        return fail({ code: "invalid_input", field: `${field}.${view === null ? "food_id" : "amount"}`, reason: "required" });
      }
      // An amount is in its food's measure, so without one it means nothing.
      if (view === null && ingredient.amount !== null) {
        return fail({ code: "invalid_input", field: `${field}.food_id`, reason: "required" });
      }
      const position = inStep.get(ingredient.step_id) ?? 0;
      inStep.set(ingredient.step_id, position + 1);
      return {
        id: ingredient.id,
        recipe_id: input.id,
        step_id: ingredient.step_id,
        position,
        food_id: ingredient.food_id,
        amount: view === null || ingredient.amount === null ? null : positiveAmount(view.food.measure, ingredient.amount, `${field}.amount`),
        optional: ingredient.optional,
        note: ingredient.note,
        original_text: null,
        original_amount: null,
        original_unit: null,
        ...times,
      };
    });
    try {
      // The estimate has to be an amount that can be held, or the recipe could never be read back.
      ingredientSum(ingredients.filter(isUsable));
    } catch (error) {
      if (error instanceof AmountError) {
        return fail({ code: "invalid_amount", field: "ingredients", reason: error.code });
      }
      throw error;
    }
    return { steps, ingredients: inStepOrder(steps, ingredients) };
  }

  /** Refuses a step or ingredient ID that another recipe has. */
  async function requireFreeIds(contents: Contents): Promise<void> {
    await storage.transaction(async (tx) => {
      for (const step of contents.steps) {
        const known = await tx.getStep(step.id);
        if (known !== null && known.recipe_id !== contents.recipe.id) {
          fail({ code: "id_in_use", id: step.id });
        }
      }
      for (const ingredient of contents.ingredients) {
        const known = await tx.getIngredient(ingredient.id);
        if (known !== null && known.recipe_id !== contents.recipe.id) {
          fail({ code: "id_in_use", id: ingredient.id });
        }
      }
    });
  }

  /** Refuses a save that would make the recipe use itself (E5), then makes or renames its dish. */
  async function prepare(context: RequestContext, contents: Contents): Promise<void> {
    const loop = loopThrough(await graph(context, contents), contents.recipe.id);
    if (loop !== null) {
      fail({ code: "recipe_loop", path: loop });
    }
    await viaCatalog(() => catalog.saveDish(context, { id: contents.recipe.output_food_id, name: contents.recipe.name }));
  }

  /** E9a, K7: the rows of a save, where a step or line that stays keeps what it was pasted or imported as. */
  function keepingOriginals(existing: Contents, sent: { steps: readonly StepRecord[]; ingredients: readonly IngredientRecord[] }): { steps: StepRecord[]; ingredients: IngredientRecord[] } {
    const steps = new Map(existing.steps.map((row) => [row.id, row]));
    const lines = new Map(existing.ingredients.map((row) => [row.id, row]));
    return {
      steps: sent.steps.map((row) => ({ ...row, original_text: steps.get(row.id)?.original_text ?? null })),
      ingredients: sent.ingredients.map((row) => {
        const line = lines.get(row.id);
        return { ...row, original_text: line?.original_text ?? null, original_amount: line?.original_amount ?? null, original_unit: line?.original_unit ?? null };
      }),
    };
  }

  /** Writes a saved recipe over the stored one. */
  async function save(context: RequestContext, existing: Contents, contents: Contents, stamp: Timestamp): Promise<void> {
    const { recipe, steps, ingredients } = contents;
    await requireFreeIds(contents);
    await prepare(context, contents);
    // A row that stays keeps the time it was made.
    const made = new Map<string, Timestamp>([...existing.steps, ...existing.ingredients].map((row) => [row.id, row.created_at]));
    await storage.transaction(async (tx) => {
      await tx.updateRecipe(recipe);
      await tx.replaceContents(
        recipe.id,
        steps.map((row) => ({ ...row, created_at: made.get(row.id) ?? stamp })),
        ingredients.map((row) => ({ ...row, created_at: made.get(row.id) ?? stamp })),
      );
      await publish(tx, stamp, { type: "recipes.recipe.changed", subject: recipe.id, data: {} });
    });
  }

  /** Deletes a recipe and its dish. Repeating it changes nothing. */
  async function archive(context: RequestContext, recipe: RecipeRecord): Promise<void> {
    // The dish first, as in a save.
    await viaCatalog(() => catalog.archiveDish(context, { id: recipe.output_food_id }));
    if (recipe.archived_at === null) {
      const stamp = nextVersion(now(), recipe.updated_at);
      await storage.transaction(async (tx) => {
        await tx.updateRecipe({ ...recipe, archived_at: stamp, updated_at: stamp });
        await publish(tx, stamp, { type: "recipes.recipe.changed", subject: recipe.id, data: {} });
      });
    }
  }

  return {
    ...createTemplates({ storage, catalog, now }),
    ...createImports({ storage, catalog, stock, now, oneSave, contentsOf, prepare, read }),
    ...createBowls({ storage, catalog, stock, now, oneSave, standing, graph }),
    ...createMealRecipes({ storage, catalog, stock, now, oneSave, archive }),

    async createRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(CreateRecipeInput, raw);
      const weight = checkShape(input);
      if (input.ai_import === null) {
        for (const list of ["steps", "ingredients"] as const) {
          const index = input[list].findIndex((row) => row.original_text !== null || ("original_amount" in row && (row.original_amount !== null || row.original_unit !== null)));
          if (index >= 0) {
            fail({ code: "invalid_input", field: `${list}.${String(index)}.original_text`, reason: "not_imported" });
          }
        }
      }

      return oneSave(async () => {
        const existing = await contentsOf(input.id);
        const stamp = now();
        const recipe: RecipeRecord = {
          id: input.id,
          output_food_id: input.output_food_id,
          from_template_id: null,
          of_meal: false,
          name: input.name,
          type: input.type,
          no_cooking: input.no_cooking,
          finished_weight_g: weight,
          finished_weight_set_at: weight === null ? null : stamp,
          original_ingredients: null,
          original_steps: null,
          unconverted: false,
          original_text: input.ai_import !== null && "text" in input.ai_import ? input.ai_import.text : null,
          original_url: input.ai_import !== null && "url" in input.ai_import ? input.ai_import.url : null,
          unverified: input.ai_import !== null,
          archived_at: null,
          created_at: stamp,
          updated_at: stamp,
        };
        const rows = await rowsFor(context, input, input.output_food_id, stamp);
        // K7: what each step and line came from.
        const steps = new Map(input.steps.map((step) => [step.id, step]));
        const lines = new Map(input.ingredients.map((line) => [line.id, line]));
        const contents: Contents = {
          recipe,
          steps: rows.steps.map((row) => ({ ...row, original_text: steps.get(row.id)?.original_text ?? null })),
          ingredients: rows.ingredients.map((row) => {
            const line = lines.get(row.id);
            return { ...row, original_text: line?.original_text ?? null, original_amount: line?.original_amount ?? null, original_unit: line?.original_unit ?? null };
          }),
        };
        if (existing !== null) {
          // The same request sent again: fine if it describes the recipe that exists, a clash otherwise.
          const same = existing.recipe.archived_at === null && existing.recipe.output_food_id === input.output_food_id && typed(existing) === typed(contents);
          if (!same) {
            return fail({ code: "id_in_use", id: input.id });
          }
          await giveLeftovers(context, stock, input.output_food_id);
          return read(context, input.id);
        }
        if ((await storage.transaction((tx) => tx.getRecipeByOutput(input.output_food_id))) !== null) {
          return fail({ code: "id_in_use", id: input.output_food_id });
        }
        await requireFreeIds(contents);
        await prepare(context, contents);
        await storage.transaction(async (tx) => {
          await tx.insertRecipe(recipe);
          await tx.replaceContents(recipe.id, contents.steps, contents.ingredients);
          await publish(tx, stamp, { type: "recipes.recipe.changed", subject: recipe.id, data: {} });
        });
        await giveLeftovers(context, stock, input.output_food_id);
        return read(context, input.id);
      });
    },

    async updateRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(UpdateRecipeInput, raw);
      const weight = checkShape(input);

      return oneSave(async () => {
        const existing = await requireContents(input.id);
        const before = existing.recipe;
        if (isMealRecipe(before)) {
          return fail({ code: "recipe_of_meal", recipe_id: input.id });
        }
        if (before.archived_at !== null) {
          return fail({ code: "recipe_archived", recipe_id: input.id });
        }
        const stamp = nextVersion(now(), before.updated_at);
        // E9a: a line that was pasted may wait on, as long as the recipe hasn't been converted.
        const unfinished = new Set<string>(before.unconverted ? existing.ingredients.filter((row) => row.original_text !== null).map((row) => row.id) : []);
        const sent = await rowsFor(context, input, before.output_food_id, stamp, unfinished);
        const unconverted = !sent.ingredients.every(isUsable);
        if (unconverted && weight !== null) {
          return fail({ code: "invalid_input", field: "finished_weight_g", reason: "unconverted" });
        }
        const recipe: RecipeRecord = {
          ...before,
          unconverted,
          name: input.name,
          type: input.type,
          no_cooking: input.no_cooking,
          finished_weight_g: weight,
          finished_weight_set_at: weight === before.finished_weight_g ? before.finished_weight_set_at : weight === null ? null : stamp,
          updated_at: stamp,
        };
        const contents: Contents = { recipe, ...keepingOriginals(existing, sent) };
        // The same contents again (a retry of a save that went through) change nothing and need no version.
        if (typed(existing) === typed(contents)) {
          return read(context, input.id);
        }
        if (before.updated_at !== input.expected_updated_at) {
          return fail({ code: "changed_since_read", recipe_id: input.id, current_updated_at: before.updated_at });
        }
        await save(context, existing, contents, stamp);
        return read(context, input.id);
      });
    },

    async convertRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(ConvertRecipeInput, raw);

      return oneSave(async () => {
        const existing = await requireContents(input.id);
        const before = existing.recipe;
        if (isMealRecipe(before)) {
          return fail({ code: "recipe_of_meal", recipe_id: input.id });
        }
        if (before.archived_at !== null) {
          return fail({ code: "recipe_archived", recipe_id: input.id });
        }
        const sent = new Map(input.lines.map((line) => [line.id, line]));
        const known = new Set(existing.ingredients.map((row) => row.id));
        const unknown = input.lines.findIndex((line) => !known.has(line.id));
        if (unknown >= 0) {
          return fail({ code: "invalid_input", field: `lines.${String(unknown)}.id`, reason: "unknown" });
        }
        const lines = existing.ingredients.map((row) => {
          const line = sent.get(row.id) ?? fail({ code: "invalid_input", field: "lines", reason: "required" });
          return { id: row.id, step_id: row.step_id, food_id: line.food_id, amount: line.amount, optional: row.optional, note: row.note };
        });
        const stamp = nextVersion(now(), before.updated_at);
        const rows = await rowsFor(context, { id: before.id, steps: [...existing.steps], ingredients: lines }, before.output_food_id, stamp);
        const contents: Contents = { recipe: { ...before, unconverted: false, unverified: false, updated_at: stamp }, ...keepingOriginals(existing, rows) };
        // A retry of a save that went through changes nothing and needs no version.
        if (!before.unconverted && !before.unverified && typed(existing) === typed(contents)) {
          return read(context, input.id);
        }
        if (before.updated_at !== input.expected_updated_at) {
          return fail({ code: "changed_since_read", recipe_id: input.id, current_updated_at: before.updated_at });
        }
        await save(context, existing, contents, stamp);
        return read(context, input.id);
      });
    },

    async archiveRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const { id } = parseInput(RecipeIdInput, raw);
      return oneSave(async () => {
        const { recipe } = await requireContents(id);
        if (isMealRecipe(recipe)) {
          return fail({ code: "recipe_of_meal", recipe_id: id });
        }
        await archive(context, recipe);
        return read(context, id);
      });
    },

    async getRecipe(context, raw) {
      requirePermission(context, "recipes:read");
      const { id } = parseInput(RecipeIdInput, raw);
      return read(context, id);
    },

    async listRecipes(context) {
      requirePermission(context, "recipes:read");
      const stored = (await standing()).filter(({ recipe }) => !isMealRecipe(recipe));
      const uses = await graph(context);
      const cooks = await storage.transaction((tx) => tx.listCooks(null));
      const byName = new Intl.Collator(context.locale);
      return stored
        .sort((a, b) => byName.compare(a.recipe.name, b.recipe.name) || (a.recipe.id < b.recipe.id ? -1 : 1))
        .map(({ recipe, rows, ingredients }) => ({
          recipe,
          finished: finishedWeightOf(recipe, ingredients),
          loop: loopFrom(uses, recipe.id),
          food_ids: [...new Set(rows.flatMap((row) => row.food_id ?? []))],
          last_cook: lastCookOf(cooks.filter((cook) => cook.recipe_id === recipe.id)),
        }));
    },

    async scaleRecipe(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(ScaleRecipeInput, raw);
      const target = positiveGrams(input.target_g, "target_g");
      const view = await read(context, input.id);
      if (view.loop !== null) {
        return fail({ code: "recipe_loop", path: view.loop });
      }
      const finished = view.finished.weight_g;
      if (finished === null) {
        return fail({ code: "no_finished_weight", recipe_id: input.id });
      }
      return { recipe_id: input.id, target_g: target, ingredients: scaledTo(usableLines(view.recipe, view.ingredients), target, finished) };
    },

    async cookableNow(context) {
      requirePermission(context, "recipes:read");
      if (stock === undefined) {
        return null;
      }
      const stored = (await standing()).filter(({ recipe }) => !isMealRecipe(recipe));
      const uses = await graph(context);
      const saved = await standingTemplates(storage);
      // A deleted food isn't offered when a meal is planned, so what is left of it doesn't count.
      const allowed = saved.flatMap((contents) => contents.parts.flatMap((part) => allowedIn(contents, part.id).map((food) => food.food_id)));
      const found = await foodsOf(context, allowed);
      const offered = (food: FoodId) => found.get(food)?.food.archived_at === null;
      const { dishes, stock: views } = await kitchen(context, stock, stored, COOKABLE, allowed.filter(offered));
      const looped = new Set(stored.filter(({ recipe }) => loopFrom(uses, recipe.id) !== null).map(({ recipe }) => recipe.output_food_id));
      // A dish that can't be made counts for a template through its own stock only.
      const makeable = new Map([...dishes].filter(([dish]) => !looped.has(dish)));
      return {
        recipes: stored.map(({ recipe, ingredients }) => ({
          recipe_id: recipe.id,
          missing: ingredients.length === 0 || looped.has(recipe.output_food_id) ? null : [...checkBatch(ingredients, dishes, views).missing],
        })),
        templates: saved.map((contents) => ({ template_id: contents.template.id, missing: unfilledParts(partsToFill(contents, 1, offered), makeable, views) })),
      };
    },

    async checkStock(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(CheckStockInput, raw);
      const target = input.target_g === null ? null : positiveGrams(input.target_g, "target_g");
      if (stock === undefined) {
        return null;
      }
      const view = await read(context, input.id);
      const finished = view.finished.weight_g;
      const usable = usableLines(view.recipe, view.ingredients);
      if (view.loop !== null || usable.length === 0 || finished === null) {
        return null;
      }
      const ingredients = target === null ? usable : scaledTo(usable, target, finished);
      const { dishes, stock: views } = await kitchenFor(context, stock, view.recipe, ingredients, COOKABLE);
      const batch = checkBatch(ingredients, dishes, views);
      return { recipe_id: input.id, lines: ingredients.map((line) => lineStock(line, batch, views)), missing: [...batch.missing] };
    },

    async checkMeals(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(CheckMealsInput, raw);
      const wanted = wantedMeals(input.meals);
      if (stock === undefined) {
        return null;
      }
      const stored = recipesFor(wanted, await standing());
      const eaten = wanted.flatMap((meal) => (meal.kind === "food" ? [meal.food_id] : []));
      const { dishes, stock: views } = await kitchen(context, stock, stored, COOKABLE, eaten);
      const meals = mealsOf(wanted, stored, await graph(context));
      return checkInOrder(meals, dishes, views);
    },

    async recipeOfFood(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(OutputFoodInput, raw);
      return storage.transaction((tx) => tx.getRecipeByOutput(input.food_id));
    },

    async planCook(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(PlanCookInput, raw);
      const view = await readCookable(context, input.id);
      const finished = view.finished.weight_g;
      const { target, ingredients } = batchOf(view, input.target_g);
      const rows = rowsOf(ingredients);
      const lines = input.used === null ? ingredients : usedLines(input.used, rows);
      const plan = { recipe_id: input.id, target_g: target ?? finished, finished: view.finished };
      if (stock === undefined) {
        return { ...plan, rows: rowViews(rows, new Map()), held: [], stock: null };
      }
      const shown = rowViews(rows, await viewsOf(context, stock, rows.map((row) => row.food_id), input.without));
      const named = [...shown.flatMap((row) => [row.fill, ...row.choices].flatMap((line) => line?.food_id ?? [])), ...lines.map((line) => line.food_id)];
      const held = heldOf(await viewsOf(context, stock, named, input.without));
      return { ...plan, rows: shown, held, stock: await stockPlanFor(context, stock, view.recipe, ingredients, lines, input.without) };
    },

    async planMeal(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(PlanMealInput, raw);
      const lines = usedLines(input.used.map((line) => ({ ...line, for_food: null })), []);
      const plan = { target_g: null, finished: { weight_g: null, estimated: false }, rows: [] };
      if (stock === undefined) {
        return { ...plan, held: [], stock: null };
      }
      const held = heldOf(await viewsOf(context, stock, lines.map((line) => line.food_id), input.without));
      return { ...plan, held, stock: await stockPlanFor(context, stock, null, [], lines, input.without) };
    },

    async checkCook(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(CookRequest, raw);
      const view = await readCookable(context, input.recipe_id);
      const made = positiveGrams(input.made_g, "made_g");
      const left = made - gramsFromZero(input.eaten_g, "eaten_g");
      if (left < 0) {
        fail({ code: "eaten_more_than_made" });
      }
      if (input.save_finished_weight) {
        if (view.recipe.no_cooking) {
          fail({ code: "no_cooking_has_no_finished_weight" });
        }
        if (view.recipe.finished_weight_g !== null) {
          fail({ code: "finished_weight_known", recipe_id: input.recipe_id });
        }
      }
      // Read even without stock, so that a line that can't be read is refused either way.
      const batch = batchOf(view, input.target_g);
      const lines = usedLines(input.used, rowsOf(batch.ingredients));
      if (stock === undefined) {
        if (input.leftovers !== null) {
          fail({ code: "invalid_input", field: "leftovers", reason: "no_stock" });
        }
        return { deductions: [], shortfalls: [] };
      }
      const leftovers = await leftoverPlan(context, stock, view.recipe, now());
      const kept = left > 0 && !leftovers.not_stocked;
      if (kept !== (input.leftovers !== null)) {
        fail({ code: "leftovers_mismatch" });
      }
      const takes = async (): Promise<CookTakes> => {
        const planned = await stockPlanFor(context, stock, view.recipe, batch.ingredients, lines, input.without);
        return {
          deductions: planned.packages.map((entry) => ({ package_id: entry.package.id, amount: toNumber(entry.amount), expected_updated_at: entry.package.updated_at })),
          shortfalls: planned.shortfalls.map((short) => ({ food_id: short.food_id, amount: toNumber(short.amount) })),
        };
      };
      if (input.leftovers === null) {
        return takes();
      }
      // What stock would refuse when the leftovers are added, found before anything is taken out.
      const dish = view.recipe.output_food_id;
      if (leftovers.date_type === "none" && input.leftovers.date !== null) {
        fail({ code: "stock_refused", refusal: { code: "food_does_not_expire", product_id: dish } });
      }
      if (leftovers.date_type !== "none" && input.leftovers.date === null) {
        fail({ code: "stock_refused", refusal: { code: "date_required", product_id: dish } });
      }
      return takes();
    },

    async recordCook(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(RecordCookInput, raw);
      const made = positiveGrams(input.made_g, "made_g");
      return oneSave(async () => {
        const { recipe: known } = await requireContents(input.recipe_id);
        return storage.transaction(async (tx) => {
          const earlier = await tx.getCook(input.id);
          if (earlier !== null) {
            return earlier.recipe_id === known.id && earlier.batch_g === made ? earlier : fail({ code: "id_in_use", id: input.id });
          }
          const stamp = now();
          const cook: CookRecord = {
            id: input.id,
            recipe_id: known.id,
            cooked_at: input.cooked_at,
            person_id: context.person,
            batch_g: made,
            undone_at: null,
            created_at: stamp,
            updated_at: stamp,
          };
          await tx.insertCook(cook);
          // E2: only over an estimate, so a weight saved meanwhile stays.
          const recipe = await tx.getRecipe(known.id);
          if (input.save_finished_weight && recipe !== null && recipe.finished_weight_g === null && !recipe.no_cooking && recipe.archived_at === null) {
            const changed = nextVersion(stamp, recipe.updated_at);
            await tx.updateRecipe({ ...recipe, finished_weight_g: made, finished_weight_set_at: changed, updated_at: changed });
            await publish(tx, stamp, { type: "recipes.recipe.changed", subject: recipe.id, data: {} });
          }
          await publish(tx, stamp, { type: "recipes.cook.recorded", subject: cook.id, data: {} });
          return cook;
        });
      });
    },

    async getCook(context, raw) {
      requirePermission(context, "recipes:read");
      return requireCook(parseInput(CookIdInput, raw).cook_id);
    },

    async markCookUndone(context, raw) {
      requirePermission(context, "recipes:write");
      const { cook_id } = parseInput(CookIdInput, raw);
      return oneSave(async () => {
        const cook = await requireCook(cook_id);
        if (cook.undone_at !== null) {
          return cook;
        }
        const stamp = nextVersion(now(), cook.updated_at);
        const undone = { ...cook, undone_at: stamp, updated_at: stamp };
        await storage.transaction(async (tx) => {
          await tx.updateCook(undone);
          await publish(tx, stamp, { type: "recipes.cook.undone", subject: cook_id, data: {} });
        });
        return undone;
      });
    },

    async checkUndo(context, raw) {
      requirePermission(context, "recipes:read");
      const { cook_id } = parseInput(CookIdInput, raw);
      await requireCook(cook_id);
      return { blocked: stock === undefined ? null : await viaStock(() => stock.checkUndoCook(context, { cook_id })) };
    },

    async listEvents(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(ListEventsInput, raw);
      const rows = await storage.transaction((tx) => tx.listEvents(input.after, input.limit));
      return rows.map(eventOf);
    },

    pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
