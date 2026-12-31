// Pasting a recipe (E9a): the two boxes read by the parser (`paste/`), each line's food found by name among the
// household's foods, and the recipe written with the text it came from. Nothing is converted: an amount is filled
// in only when the line states it in the food's measure or a thousand times that.
import { giveLeftovers } from "./stock-access.ts";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import { ImportRecipeInput, ReadPastedInput } from "@gramstock/recipes-contract/inputs";
import type { PastedIngredient, PasteProblem, PastedRead, RecipeView } from "@gramstock/recipes-contract/inputs";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { IngredientNote, StepText } from "@gramstock/recipes-contract/records";
import type { IngredientRecord, RecipeRecord, StepRecord } from "@gramstock/recipes-contract/records";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { AmountError, MAX_AMOUNT } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import { newId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import type { FoodId, RecipeId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { Serializer } from "@gramstock/shared/serializer";
import { normalizeText } from "@gramstock/shared/text";
import { viaCatalog } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { noteOf, readLines } from "./paste/lines.ts";
import { foodFinder, placeInSteps } from "./paste/match.ts";
import { readSteps } from "./paste/steps.ts";
import { fail, parseInput, positiveAmount, requirePermission } from "./support.ts";
import { isUsable } from "./usable.ts";
import { ingredientSum } from "./weight.ts";

const MAX_LINES = 500;
const MAX_STEPS = 200;
const MAX_STEP_TEXT = 4000;
const MAX_NOTE = 200;

/** A recipe as it is kept, with what belongs to it. */
interface Contents {
  readonly recipe: RecipeRecord;
  readonly steps: readonly StepRecord[];
  readonly ingredients: readonly IngredientRecord[];
}

export interface ImportOptions {
  readonly storage: RecipesStorage;
  readonly catalog: CatalogForRecipes;
  readonly stock: StockForRecipes | undefined;
  readonly now: () => Timestamp;
  readonly oneSave: Serializer;
  readonly contentsOf: (id: RecipeId) => Promise<Contents | null>;
  /** Refuses a loop, then makes the dish. */
  readonly prepare: (context: RequestContext, contents: Contents) => Promise<void>;
  readonly read: (context: RequestContext, id: RecipeId) => Promise<RecipeView>;
}

/** The two boxes read against these foods. */
function readPaste(ingredients: string, stepsBox: string, foods: readonly FoodView[]) {
  const pasted = readLines(ingredients);
  const { steps, by } = readSteps(stepsBox);
  const find = foodFinder(foods.map(({ kind, food }) => ({ id: food.id, kind, name: food.name })));
  const byId = new Map<FoodId, FoodView>(foods.map((view) => [view.food.id, view]));
  const found = pasted.flatMap((line) => {
    if (line.kind !== "ingredient") {
      return [];
    }
    const match = find(line);
    const food = match === null ? null : (byId.get(match.id)?.food ?? null);
    const { stated } = line;
    const amount = food !== null && stated !== null && stated.measure === food.measure && stated.amount <= MAX_AMOUNT ? stated.amount : null;
    const note = noteOf(line, match?.kept ?? "name");
    return [{ line, food, amount, note: note === null ? null : normalizeText(note).trim() || null, names: food === null ? [line.name] : [line.name, food.name] }];
  });
  const places = placeInSteps(steps, found.map(({ names }) => names));
  const placed = found.map((entry, index) => ({ ...entry, step: places[index] ?? 0 }));

  const problems: PasteProblem[] = [];
  if (found.length > MAX_LINES) {
    problems.push({ code: "too_many_lines", count: found.length });
  }
  if (steps.length > MAX_STEPS) {
    problems.push({ code: "too_many_steps", count: steps.length });
  }
  for (const [index, step] of steps.entries()) {
    if (normalizeText(step).length > MAX_STEP_TEXT) {
      problems.push({ code: "step_too_long", step: index + 1 });
    }
  }
  for (const { line, note } of found) {
    if (note !== null && note.length > MAX_NOTE) {
      problems.push({ code: "line_too_long", text: line.text });
    }
  }
  return { found: placed, steps, by, problems, headings: pasted.flatMap((line) => (line.kind === "heading" ? [line.text] : [])) };
}

export function createImports(options: ImportOptions): Pick<Recipes, "readPasted" | "importRecipe"> {
  const { storage, catalog, stock, now, oneSave, contentsOf, prepare, read } = options;

  return {
    async readPasted(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(ReadPastedInput, raw);
      const paste = readPaste(input.ingredients, input.steps, await viaCatalog(() => catalog.listFoods(context)));
      return {
        lines: paste.found.map(({ line, food, amount, note, step }): PastedIngredient => ({ text: line.text, food_id: food?.id ?? null, amount, optional: line.optional, note, step })),
        headings: paste.headings,
        steps: { texts: [...paste.steps], by: paste.by },
        problems: paste.problems,
      } satisfies PastedRead;
    },

    async importRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(ImportRecipeInput, raw);

      return oneSave(async () => {
        const existing = await contentsOf(input.id);
        if (existing !== null) {
          // Asked before anything is matched: the foods may have changed since the first time.
          const { recipe } = existing;
          const same =
            recipe.archived_at === null &&
            recipe.output_food_id === input.output_food_id &&
            recipe.name === input.name &&
            recipe.original_ingredients === input.ingredients &&
            recipe.original_steps === input.steps;
          if (!same) {
            return fail({ code: "id_in_use", id: input.id });
          }
          await giveLeftovers(context, stock, input.output_food_id);
          return read(context, input.id);
        }
        if ((await storage.transaction((tx) => tx.getRecipeByOutput(input.output_food_id))) !== null) {
          return fail({ code: "id_in_use", id: input.output_food_id });
        }
        // The dish of an earlier try that stopped halfway has the recipe's name, and is not one of its ingredients.
        const foods = (await viaCatalog(() => catalog.listFoods(context))).filter((view) => view.food.id !== input.output_food_id);
        const paste = readPaste(input.ingredients, input.steps, foods);
        const [problem] = paste.problems;
        if (problem !== undefined) {
          return fail({ code: "paste_refused", problem });
        }
        if (paste.steps.length === 0) {
          return fail({ code: "no_steps" });
        }

        const stamp = now();
        const times = { created_at: stamp, updated_at: stamp };
        const steps: StepRecord[] = paste.steps.map((text, position) => ({ id: newId(RecipeStepId), recipe_id: input.id, position, text: StepText.parse(text), original_text: text, timers: [], ...times }));
        const inStep = new Map<RecipeStepId, number>();
        const ingredients = paste.found.map(({ line, food, amount, note, step: place }, index): IngredientRecord => {
          const step = steps[place];
          if (step === undefined) {
            return fail({ code: "no_steps" });
          }
          const position = inStep.get(step.id) ?? 0;
          inStep.set(step.id, position + 1);
          return {
            id: newId(RecipeIngredientId),
            recipe_id: input.id,
            step_id: step.id,
            position,
            food_id: food?.id ?? null,
            amount: food === null || amount === null ? null : positiveAmount(food.measure, amount, `ingredients.${String(index)}`),
            optional: line.optional,
            note: note === null ? null : IngredientNote.parse(note),
            original_text: line.text,
            original_amount: null,
            original_unit: null,
            ...times,
          };
        });
        const unconverted = !ingredients.every(isUsable);
        try {
          // As in a save: the estimate has to be an amount that can be held.
          ingredientSum(unconverted ? [] : ingredients.filter(isUsable));
        } catch (error) {
          if (error instanceof AmountError) {
            return fail({ code: "invalid_amount", field: "ingredients", reason: error.code });
          }
          throw error;
        }
        const recipe: RecipeRecord = {
          id: input.id,
          output_food_id: input.output_food_id,
          from_template_id: null,
          of_meal: false,
          name: input.name,
          type: null,
          no_cooking: false,
          finished_weight_g: null,
          finished_weight_set_at: null,
          original_ingredients: input.ingredients,
          original_steps: input.steps,
          unconverted,
          original_text: null,
          original_url: null,
          unverified: false,
          archived_at: null,
          ...times,
        };
        await prepare(context, { recipe, steps, ingredients });
        await storage.transaction(async (tx) => {
          await tx.insertRecipe(recipe);
          await tx.replaceContents(recipe.id, steps, ingredients);
          await publish(tx, stamp, { type: "recipes.recipe.changed", subject: recipe.id, data: {} });
        });
        await giveLeftovers(context, stock, input.output_food_id);
        return read(context, input.id);
      });
    },
  };
}
