// F14: a meal from a template. A bowl is an ordinary recipe that belongs to one meal: filled from what the meals
// before it leave in the house, made when the meal is planned and deleted with it. Its dish is a product outside the
// food list, named with the date. Also what stock has for a template's page (E12), which reads the same things.
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { FoodName } from "@gramstock/catalog-contract/records";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { BowlRecipe, CheckTemplateStockInput, FillTemplateInput, PrepareBowlInput, TemplateMealInput } from "@gramstock/recipes-contract/inputs";
import type { BowlPartView, TemplateMeal } from "@gramstock/recipes-contract/inputs";
import { AmountEach, StepText } from "@gramstock/recipes-contract/records";
import type { IngredientRecord, RecipeRecord, StepRecord } from "@gramstock/recipes-contract/records";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import type { StockOn } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { localDateOf } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import type { FoodId, RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { Serializer } from "@gramstock/shared/serializer";
import { fillBowl, lotsLeft, stockOf } from "./bowl.ts";
import { foodsById } from "./catalog-access.ts";
import { unfilledParts } from "./cookable-template.ts";
import { dishesOf, mealsOf, recipesFor, wantedMeals } from "./dishes.ts";
import type { StandingRecipe } from "./dishes.ts";
import { loopFrom } from "./loops.ts";
import type { Uses } from "./loops.ts";
import { leftAfter } from "./meals.ts";
import { dishNameOf, makeMealRecipe } from "./meal-recipes.ts";
import { viaStock } from "./stock-access.ts";
import { fail, parseInput, positiveAmount, positiveGrams, requirePermission } from "./support.ts";
import { notExpired, stockForParts } from "./template-stock.ts";
import { allowedIn, foodsIn, partsToFill, requireIn, rowsOfPart, timesEach } from "./templates.ts";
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
}


export function createBowls(options: BowlsOptions): Pick<Recipes, "checkTemplateStock" | "fillTemplate" | "templateMeal" | "prepareBowl" | "createBowl"> {
  const { storage, catalog, stock, now, standing, graph } = options;

  /** A template that isn't deleted, and those of its foods still in the food list. */
  async function readTemplate(context: RequestContext, id: RecipeTemplateId) {
    const contents = await storage.transaction((tx) => requireIn(tx, id));
    if (contents.template.archived_at !== null) {
      fail({ code: "template_archived", template_id: id });
    }
    const found = await foodsById(catalog, context, foodsIn(contents));
    return { contents, foods: new Map([...found].filter(([, view]) => view.food.archived_at === null)) };
  }

  /** Each part with the foods it may use and one person's amount of each, by name. */
  function offersOf(context: RequestContext, contents: Contents, foods: ReadonlyMap<FoodId, FoodView>) {
    const byName = new Intl.Collator(context.locale);
    return contents.parts.map((part) => ({
      part,
      offers: allowedIn(contents, part.id)
        .flatMap(({ food_id, amount_each }) => {
          const view = foods.get(food_id);
          return view === undefined ? [] : [{ food_id, view, each: amount_each }];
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
        picks: part.min_count,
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
        missing: unfilledParts(partsToFill(contents, times, (food) => foods.has(food)), makeable, stockOf(there.foods, notExpired(there.lots))),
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
          picks: part.min_count,
          max: part.max_count,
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
            name: part.name,
            first_food_id: rowsOfPart(contents, part.id)[0]?.food_id ?? fail({ code: "invalid_input", field: "parts", reason: "no_rows" }),
            min_count: part.min_count,
            max_count: part.max_count,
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
                date_origin: choice.date_origin,
                missing: [...choice.missing],
              };
            }),
          };
        }),
      };
    },

    async templateMeal(context, raw) {
      requirePermission(context, "recipes:read");
      const { id, without } = parseInput(TemplateMealInput, raw);
      const { contents, foods } = await readTemplate(context, id);
      const parts = offersOf(context, contents, foods);
      const ids = [...new Set(parts.flatMap(({ offers }) => offers.map((offer) => offer.food_id)))];
      const views = stock === undefined || ids.length === 0 ? [] : await viaStock(() => stock.availableMany(context, { food_ids: ids, without }));
      const there = new Map(views.map((view) => [view.food_id, view]));

      return {
        groups: parts.map(({ part, offers }) => {
          // By product: a category is one of its products in the house, and two foods can hold the same one.
          const held = new Map<FoodId, TemplateMeal["groups"][number]["choices"][number]>();
          for (const { food_id, each } of offers) {
            const view = there.get(food_id);
            if (view?.status === "not_stocked") {
              held.set(food_id, { food_id, amount_each: each, in_stock: null });
              continue;
            }
            for (const holding of view?.holdings ?? []) {
              if (holding.own_amount > 0 && !held.has(holding.product_id)) {
                held.set(holding.product_id, { food_id: holding.product_id, amount_each: each, in_stock: toNumber(holding.own_amount) });
              }
            }
          }
          const choices = held.size > 0 ? [...held.values()] : offers.map(({ food_id, each }) => ({ food_id, amount_each: each, in_stock: stock === undefined ? null : 0 }));
          const [only, second] = choices;
          return { part_id: part.id, fill: second === undefined ? (only?.food_id ?? null) : null, choices };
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
        // The minimum gives way when too few of the part's foods are left in the food list.
        if ((part.max_count !== null && picks.length > part.max_count) || picks.length < Math.min(part.min_count, offers.length)) {
          refuse(index, "wrong_count");
        }
        if (picks.length === 0) {
          continue;
        }
        const step_id = newId(RecipeStepId);
        // Without instructions the step says what goes in.
        steps.push({ id: step_id, text: part.instructions ?? StepText.parse(new Intl.ListFormat(context.locale, { type: "unit" }).format(picks.map((pick) => pick.view.food.name)).slice(0, 4000)), timers: [] });
        for (const [position, { food_id, view, each }] of picks.entries()) {
          const id = newId(RecipeIngredientId);
          portion += each;
          ingredients.push({ id, step_id, food_id, amount: each * input.people, optional: false, note: null });
          rows.push({ id, recipe_id: input.recipe_id, step_id, position, food_id, amount: positiveAmount(view.food.measure, each * input.people, "people"), optional: false, note: null, original_text: null, original_amount: null, original_unit: null, created_at: stamp, updated_at: stamp });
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
      });
    },

    async createBowl(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(BowlRecipe, raw);
      await makeMealRecipe(context, options, { recipe: recordOf(input, now()), dish_name: input.dish_name, steps: input.steps, ingredients: input.ingredients });
    },
  };
}

/** A new bowl's recipe. Its portions are the sum of what goes in, so its weight always is too, as without cooking (E3). */
function recordOf(bowl: { recipe_id: RecipeId; output_food_id: FoodId; template_id: RecipeTemplateId; name: FoodName }, stamp: Timestamp): RecipeRecord {
  return {
    id: bowl.recipe_id,
    output_food_id: bowl.output_food_id,
    from_template_id: bowl.template_id,
    of_meal: false,
    name: bowl.name,
    type: null,
    no_cooking: true,
    finished_weight_g: null,
    finished_weight_set_at: null,
    original_ingredients: null,
    original_steps: null,
    unconverted: false,
    original_text: null,
    original_url: null,
    unverified: false,
    archived_at: null,
    created_at: stamp,
    updated_at: stamp,
  };
}
