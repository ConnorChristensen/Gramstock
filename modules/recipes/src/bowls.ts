// F14: a meal from a template. A bowl is an ordinary recipe that belongs to one meal: filled from what the meals
// before it leave in the house, made when the meal is planned and deleted with it. Its dish is a product outside the
// food list, named with the date. Also what stock has for a template's page (E12), which reads the same things.
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { FoodName } from "@gramstock/catalog-contract/records";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { BowlRecipe, CheckTemplateStockInput, FillTemplateInput, PrepareBowlInput, RecipeIdInput } from "@gramstock/recipes-contract/inputs";
import type { BowlPartView } from "@gramstock/recipes-contract/inputs";
import { AmountEach, StepText } from "@gramstock/recipes-contract/records";
import type { IngredientRecord, RecipeRecord, StepRecord } from "@gramstock/recipes-contract/records";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import type { StockOn } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { localDateOf } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import type { FoodId, RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { Serializer } from "@gramstock/shared/serializer";
import { fillBowl, lotsLeft, stockOf } from "./bowl.ts";
import { foodsById, viaCatalog } from "./catalog-access.ts";
import { unfilledParts } from "./cookable-template.ts";
import { dishesOf, isBowl, mealsOf, recipesFor, wantedMeals } from "./dishes.ts";
import type { StandingRecipe } from "./dishes.ts";
import { publish } from "./events.ts";
import { loopFrom } from "./loops.ts";
import type { Uses } from "./loops.ts";
import { leftAfter } from "./meals.ts";
import { viaStock } from "./stock-access.ts";
import { fail, parseInput, positiveAmount, positiveGrams, requirePermission } from "./support.ts";
import { notExpired, stockForParts } from "./template-stock.ts";
import { choicesByPart, partsToFill, requireIn, timesEach, withoutDeleted } from "./templates.ts";
import type { Contents } from "./templates.ts";

export interface BowlsOptions {
  readonly storage: RecipesStorage;
  readonly catalog: CatalogForRecipes;
  readonly stock: StockForRecipes | undefined;
  readonly now: () => Timestamp;
  /** Saves run one at a time, across the module. */
  readonly oneSave: Serializer;
  /** Every recipe that isn't deleted. */
  readonly standing: () => Promise<StandingRecipe[]>;
  /** Who uses whom, with `proposed` counted in. */
  readonly graph: (context: RequestContext, proposed?: { recipe: RecipeRecord; steps: readonly StepRecord[]; ingredients: readonly IngredientRecord[] }) => Promise<Uses>;
  readonly archive: (context: RequestContext, recipe: RecipeRecord) => Promise<void>;
}

/** The most earlier dishes of a template asked for a date type. */
const MOST_ASKED = 20;

/** The dish's name: the template's, with the day it is planned for, in the person's language. A long name is cut, never the date. */
function dishNameOf(name: string, date: LocalDate, locale: string): FoodName {
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  const longest = 200 - day.length - 2;
  return FoodName.parse(`${name.length <= longest ? name : name.slice(0, longest).trimEnd()}, ${day}`);
}

export function createBowls(options: BowlsOptions): Pick<Recipes, "checkTemplateStock" | "fillTemplate" | "prepareBowl" | "createBowl" | "archiveBowl"> {
  const { storage, catalog, stock, now, oneSave, standing, graph, archive } = options;

  /** A template that isn't deleted, and those of its foods still in the food list. */
  async function readTemplate(context: RequestContext, id: RecipeTemplateId) {
    const contents = await storage.transaction((tx) => requireIn(tx, id));
    if (contents.template.archived_at !== null) {
      fail({ code: "template_archived", template_id: id });
    }
    const found = await foodsById(catalog, context, contents.choices.map((choice) => choice.food_id));
    return { contents, foods: new Map([...found].filter(([, view]) => view.food.archived_at === null)) };
  }

  /** Each part with the foods it may use and one person's amount of each, by name. */
  function offersOf(context: RequestContext, contents: Contents, foods: ReadonlyMap<FoodId, FoodView>) {
    const byName = new Intl.Collator(context.locale);
    const byPart = choicesByPart(contents.choices);
    return contents.parts.map((part) => ({
      part,
      offers: (byPart.get(part.id) ?? [])
        .flatMap((choice) => {
          const view = foods.get(choice.food_id);
          // A part of several foods has an amount on each, the others one for the part.
          const each = choice.amount_each ?? part.amount_each;
          return view === undefined || each === null ? [] : [{ food_id: choice.food_id, view, each }];
        })
        .sort((a, b) => byName.compare(a.view.food.name, b.view.food.name) || (a.food_id < b.food_id ? -1 : 1)),
    }));
  }

  async function stockOn(context: RequestContext, foods: readonly FoodId[], on: LocalDate): Promise<StockOn> {
    const food_ids = [...new Set(foods)];
    // Without the stock module nothing is known to be missing.
    return stock === undefined ? { foods: food_ids.map((food_id) => ({ status: "not_stocked", food_id })), lots: [] } : viaStock(() => stock.availableOn(context, { food_ids, on }));
  }

  /** Every recipe that isn't deleted, who uses whom, and the dishes in a loop, which can't be made. */
  async function household(context: RequestContext) {
    const everything = await standing();
    const uses = await graph(context);
    return { everything, uses, looped: new Set(everything.flatMap(({ recipe }) => (loopFrom(uses, recipe.id) === null ? [] : [recipe.output_food_id]))) };
  }

  /** The newest dish of the same template that has a date type, or null. */
  async function datesFrom(context: RequestContext, template: RecipeTemplateId): Promise<FoodId | null> {
    if (stock === undefined) {
      return null;
    }
    const made = (await storage.transaction((tx) => tx.listRecipes())).filter((recipe) => recipe.from_template_id === template).sort((a, b) => (a.id < b.id ? 1 : -1));
    for (const { output_food_id } of made.slice(0, MOST_ASKED)) {
      const shelf = await viaStock(() => stock.effectiveShelfLife(context, { food_id: output_food_id }));
      if ("value" in shelf.date_type) {
        return output_food_id;
      }
    }
    return null;
  }

  return {
    async checkTemplateStock(context, raw) {
      requirePermission(context, "recipes:read");
      const { id, times } = parseInput(CheckTemplateStockInput, raw);
      positiveGrams(times, "times");
      if (stock === undefined) {
        return null;
      }
      const { contents, foods } = await readTemplate(context, id);
      const { everything, looped } = await household(context);
      const recipes = recipesFor([], everything);
      const parts = offersOf(context, contents, foods).map(({ part, offers }) => ({
        id: part.id,
        picks: part.pick_count,
        choices: offers.map(({ food_id, each }) => ({ food: food_id, amount: timesEach(each, times) })),
      }));
      const today = localDateOf(now(), context.time_zone);
      const there = await stockOn(
        context,
        [...recipes.flatMap((row) => row.ingredients.map((line) => line.food_id)), ...parts.flatMap(({ choices }) => choices.map((choice) => choice.food))],
        today,
      );
      // A dish in a loop counts through its own stock only, as for "cookable now".
      const makeable = new Map([...dishesOf(recipes)].filter(([dish]) => !looped.has(dish)));
      return {
        template_id: id,
        today,
        missing: unfilledParts(partsToFill(withoutDeleted(contents, foods), times), makeable, stockOf(there.foods, notExpired(there.lots))),
        parts: stockForParts(parts, makeable, there),
      };
    },

    async fillTemplate(context, raw) {
      requirePermission(context, "recipes:read");
      const input = parseInput(FillTemplateInput, raw);
      const wanted = wantedMeals(input.before);
      const { contents, foods } = await readTemplate(context, input.template_id);
      // A dish in a loop can't be cooked with, so it isn't offered.
      const { everything, uses, looped } = await household(context);
      const parts = offersOf(context, contents, foods).map(({ part, offers }) => ({ part, offers: offers.filter((offer) => !looped.has(offer.food_id)) }));

      const stored = recipesFor(wanted, everything);
      const eaten = wanted.flatMap((meal) => (meal.kind === "food" ? [meal.food_id] : []));
      const there = await stockOn(context, [...stored.flatMap((row) => row.ingredients.map((line) => line.food_id)), ...eaten, ...parts.flatMap(({ offers }) => offers.map((offer) => offer.food_id))], input.on);
      const dishes = dishesOf(stored);
      // The meals before it are checked as the plan does (F9): nothing expired today is counted for them.
      const forOthers = there.lots.filter((lot) => lot.past_today !== "expired");
      const left = leftAfter(mealsOf(wanted, stored, uses), dishes, stockOf(there.foods, forOthers));
      const used = new Map<FoodId, number>();
      for (const lot of forOthers) {
        used.set(lot.product_id, (used.get(lot.product_id) ?? 0) + lot.amount);
      }
      for (const [product, held] of used) {
        used.set(product, held - (left.get(product) ?? held));
      }

      const filled = fillBowl(
        parts.map(({ part, offers }) => ({
          id: part.id,
          picks: part.pick_count,
          optional: part.optional,
          choices: offers.map(({ food_id, view, each }) => ({ food: food_id, amount: Grams.parse(positiveAmount(view.food.measure, each * input.people, "people")) })),
        })),
        new Map([...dishes].filter(([dish]) => !looped.has(dish))),
        there.foods,
        lotsLeft(there.lots, used),
      );
      const today = stockOf(there.foods, there.lots);
      return {
        template: contents.template,
        parts: parts.map(({ part, offers }): BowlPartView => {
          const found = filled.find((row) => row.id === part.id);
          return {
            id: part.id,
            kind: part.kind,
            category_id: part.category_id,
            name: part.name,
            pick_count: part.pick_count,
            optional: part.optional,
            picks: [...(found?.picks ?? [])],
            choices: (found?.choices ?? []).map((choice) => {
              const held = today.get(choice.food);
              return {
                food_id: choice.food,
                each: AmountEach.parse(offers.find((offer) => offer.food_id === choice.food)?.each),
                need: choice.need,
                in_stock: held?.status === "stocked" ? held.amount : null,
                left: choice.left,
                relies_on: choice.relies_on,
                date: choice.date,
                missing: [...choice.missing],
              };
            }),
          };
        }),
      };
    },

    async prepareBowl(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(PrepareBowlInput, raw);
      const { contents, foods } = await readTemplate(context, input.template_id);
      const { template } = contents;
      if (template.updated_at !== input.template_updated_at) {
        fail({ code: "template_changed_since_read", template_id: template.id, current_updated_at: template.updated_at });
      }
      const refuse = (index: number, reason: string): never => fail({ code: "invalid_input", field: `parts.${String(index)}.food_ids`, reason });
      for (const [index, { part_id, food_ids }] of input.parts.entries()) {
        if (!contents.parts.some((part) => part.id === part_id) || input.parts.findIndex((other) => other.part_id === part_id) !== index) {
          refuse(index, "unknown_part");
        }
        if (new Set(food_ids).size !== food_ids.length) {
          refuse(index, "duplicate_ids");
        }
      }

      const steps: BowlRecipe["steps"] = [];
      const ingredients: BowlRecipe["ingredients"] = [];
      const rows: IngredientRecord[] = [];
      const stamp = now();
      let portion = 0;
      for (const { part, offers } of offersOf(context, contents, foods)) {
        const index = input.parts.findIndex((row) => row.part_id === part.id);
        const picks = (input.parts[index]?.food_ids ?? []).map((food_id) => offers.find((offer) => offer.food_id === food_id) ?? refuse(index, "not_allowed"));
        // One that isn't optional is filled as far as its foods in the food list go.
        if (picks.length > part.pick_count || (!part.optional && picks.length < Math.min(part.pick_count, offers.length))) {
          refuse(index, "wrong_count");
        }
        if (picks.length === 0) {
          continue;
        }
        const step_id = newId(RecipeStepId);
        // Without instructions the step says what goes in.
        steps.push({ id: step_id, text: part.instructions ?? StepText.parse(new Intl.ListFormat(context.locale, { type: "unit" }).format(picks.map((pick) => pick.view.food.name)).slice(0, 4000)) });
        for (const [position, { food_id, view, each }] of picks.entries()) {
          const id = newId(RecipeIngredientId);
          portion += each;
          ingredients.push({ id, step_id, food_id, amount: each * input.people, optional: false, note: null });
          rows.push({ id, recipe_id: input.recipe_id, step_id, position, food_id, amount: positiveAmount(view.food.measure, each * input.people, "people"), optional: false, note: null, original_text: null, created_at: stamp, updated_at: stamp });
        }
      }
      if (ingredients.length === 0) {
        fail({ code: "invalid_input", field: "parts", reason: "empty" });
      }
      // The batch has to be an amount that can be held.
      positiveAmount("g", portion * input.people, "people");
      const recipe = recordOf({ recipe_id: input.recipe_id, output_food_id: input.output_food_id, template_id: template.id, name: template.name }, stamp);
      const loop = loopFrom(await graph(context, { recipe, steps: [], ingredients: rows }), recipe.id);
      if (loop !== null) {
        fail({ code: "recipe_loop", path: loop });
      }
      return BowlRecipe.parse({
        recipe_id: input.recipe_id,
        output_food_id: input.output_food_id,
        template_id: template.id,
        name: template.name,
        dish_name: dishNameOf(template.name, input.date, context.locale),
        steps,
        ingredients,
        portion_g: portion,
        dates_from: await datesFrom(context, template.id),
      });
    },

    async createBowl(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(BowlRecipe, raw);
      await oneSave(async () => {
        const [existing, other] = await storage.transaction(async (tx) => [await tx.getRecipe(input.recipe_id), await tx.getRecipeByOutput(input.output_food_id)]);
        if (existing !== null) {
          return existing.from_template_id === input.template_id && existing.output_food_id === input.output_food_id ? undefined : fail({ code: "id_in_use", id: input.recipe_id });
        }
        if (other !== null) {
          return fail({ code: "id_in_use", id: input.output_food_id });
        }
        // The foods were checked when the bowl was prepared: one deleted since stays, as in any saved recipe.
        const foods = await foodsById(catalog, context, input.ingredients.map((line) => line.food_id));
        await viaCatalog(() => catalog.saveDish(context, { id: input.output_food_id, name: input.dish_name, listed: false }));
        const stamp = now();
        const times = { created_at: stamp, updated_at: stamp };
        await storage.transaction(async (tx) => {
          await tx.insertRecipe(recordOf(input, stamp));
          await tx.replaceContents(
            input.recipe_id,
            input.steps.map((step, position) => ({ ...step, recipe_id: input.recipe_id, position, original_text: null, ...times })),
            input.ingredients.map((line, index) => ({
              ...line,
              original_text: null,
              recipe_id: input.recipe_id,
              position: input.ingredients.slice(0, index).filter((earlier) => earlier.step_id === line.step_id).length,
              amount: positiveAmount(foods.get(line.food_id)?.food.measure ?? "g", line.amount, `ingredients.${String(index)}.amount`),
              ...times,
            })),
          );
          await publish(tx, stamp, { type: "recipes.recipe.changed", subject: input.recipe_id, data: {} });
        });
      });
    },

    async archiveBowl(context, raw) {
      requirePermission(context, "recipes:write");
      const { id } = parseInput(RecipeIdInput, raw);
      await oneSave(async () => {
        const recipe = await storage.transaction((tx) => tx.getRecipe(id));
        if (recipe === null || !isBowl(recipe)) {
          return fail({ code: "recipe_not_found", recipe_id: id });
        }
        await archive(context, recipe);
      });
    },
  };
}

/** A new bowl's recipe. Its portions are the sum of what goes in, so its weight always is too, as without cooking (E3). */
function recordOf(bowl: { recipe_id: RecipeId; output_food_id: FoodId; template_id: RecipeTemplateId; name: FoodName }, stamp: Timestamp): RecipeRecord {
  return {
    id: bowl.recipe_id,
    output_food_id: bowl.output_food_id,
    from_template_id: bowl.template_id,
    name: bowl.name,
    no_cooking: true,
    finished_weight_g: null,
    finished_weight_set_at: null,
    original_ingredients: null,
    original_steps: null,
    unconverted: false,
    archived_at: null,
    created_at: stamp,
    updated_at: stamp,
  };
}
