// F14, F15: the recipe of one meal, made from a template or from what was logged, and deleted with the meal. Its
// dish is a product outside the food list, named with the date.
import { FoodName } from "@gramstock/catalog-contract/records";
import type { Recipes } from "@gramstock/recipes-contract/api";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { MealRecipe, RecipeIdInput } from "@gramstock/recipes-contract/inputs";
import type { BowlRecipe } from "@gramstock/recipes-contract/inputs";
import { StepText } from "@gramstock/recipes-contract/records";
import type { RecipeRecord } from "@gramstock/recipes-contract/records";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import type { RecipesStorage } from "@gramstock/recipes-contract/storage";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { Serializer } from "@gramstock/shared/serializer";
import { foodsById, viaCatalog } from "./catalog-access.ts";
import { isMealRecipe } from "./dishes.ts";
import { publish } from "./events.ts";
import { giveLeftovers } from "./stock-access.ts";
import { fail, parseInput, positiveAmount, requirePermission } from "./support.ts";
import { requireIn } from "./templates.ts";

export interface MealRecipesOptions {
  readonly storage: RecipesStorage;
  readonly catalog: CatalogForRecipes;
  readonly stock: StockForRecipes | undefined;
  readonly now: () => Timestamp;
  /** Saves run one at a time, across the module. */
  readonly oneSave: Serializer;
  readonly archive: (context: RequestContext, recipe: RecipeRecord) => Promise<void>;
}

/** The dish's name: the meal's or its template's, with its day, in the person's language. A long name is cut, never the date. */
export function dishNameOf(name: string, date: LocalDate, locale: string): FoodName {
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  const longest = 200 - day.length - 2;
  return FoodName.parse(`${name.length <= longest ? name : name.slice(0, longest).trimEnd()}, ${day}`);
}

interface NewMealRecipe {
  readonly recipe: RecipeRecord;
  readonly dish_name: FoodName;
  readonly steps: BowlRecipe["steps"];
  readonly ingredients: BowlRecipe["ingredients"];
}

/** Makes the dish and writes the recipe. Repeating it changes nothing. */
export async function makeMealRecipe(context: RequestContext, options: Omit<MealRecipesOptions, "archive">, made: NewMealRecipe): Promise<void> {
  const { storage, catalog, stock, now, oneSave } = options;
  const { recipe } = made;
  const dish = recipe.output_food_id;
  await oneSave(async () => {
    const [existing, other] = await storage.transaction(async (tx) => [await tx.getRecipe(recipe.id), await tx.getRecipeByOutput(dish)]);
    if (existing !== null) {
      if (existing.from_template_id !== recipe.from_template_id || existing.of_meal !== recipe.of_meal || existing.output_food_id !== dish || existing.archived_at !== null) {
        return fail({ code: "id_in_use", id: recipe.id });
      }
      // Asked again, as the first try may have stopped before this.
      return giveLeftovers(context, stock, dish);
    }
    if (other !== null) {
      return fail({ code: "id_in_use", id: dish });
    }
    // The foods were checked when the meal was: one deleted since stays, as in any saved recipe.
    const foods = await foodsById(catalog, context, made.ingredients.map((line) => line.food_id));
    await viaCatalog(() => catalog.saveDish(context, { id: dish, name: made.dish_name, listed: false }));
    const stamp = now();
    const times = { created_at: stamp, updated_at: stamp };
    await storage.transaction(async (tx) => {
      await tx.insertRecipe(recipe);
      await tx.replaceContents(
        recipe.id,
        made.steps.map((step, position) => ({ ...step, recipe_id: recipe.id, position, original_text: null, ...times })),
        made.ingredients.map((line, index) => ({
          ...line,
          original_text: null,
          original_amount: null,
          original_unit: null,
          recipe_id: recipe.id,
          position: made.ingredients.slice(0, index).filter((earlier) => earlier.step_id === line.step_id).length,
          amount: positiveAmount(foods.get(line.food_id)?.food.measure ?? "g", line.amount, `ingredients.${String(index)}.amount`),
          ...times,
        })),
      );
      await publish(tx, stamp, { type: "recipes.recipe.changed", subject: recipe.id, data: {} });
    });
    await giveLeftovers(context, stock, dish);
  });
}

export function createMealRecipes(options: MealRecipesOptions): Pick<Recipes, "createMealRecipe" | "archiveMealRecipe"> {
  const { storage, catalog, now, oneSave, archive } = options;

  return {
    async createMealRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const input = parseInput(MealRecipe, raw);
      const foods = await foodsById(catalog, context, input.ingredients.map((line) => line.food_id));
      const names = input.ingredients.map((line) => foods.get(line.food_id)?.food.name ?? fail({ code: "food_not_found", food_id: line.food_id }));
      const { template_id } = input;
      if (template_id !== null) {
        await storage.transaction((tx) => requireIn(tx, template_id));
      }
      const step_id = newId(RecipeStepId);
      const stamp = now();
      await makeMealRecipe(context, options, {
        // What went in is what it weighs, until the cook says otherwise, as without cooking (E3).
        recipe: { id: input.recipe_id, output_food_id: input.output_food_id, from_template_id: template_id, of_meal: template_id === null, name: input.name, type: null, no_cooking: true, finished_weight_g: null, finished_weight_set_at: null, original_ingredients: null, original_steps: null, unconverted: false, original_text: null, original_url: null, unverified: false, archived_at: null, created_at: stamp, updated_at: stamp },
        dish_name: dishNameOf(input.name, input.date, context.locale),
        steps: [{ id: step_id, text: StepText.parse(new Intl.ListFormat(context.locale, { type: "unit" }).format(names).slice(0, 4000)), timers: [] }],
        ingredients: input.ingredients.map((line) => ({ ...line, id: newId(RecipeIngredientId), step_id, optional: false, note: null })),
      });
    },

    async archiveMealRecipe(context, raw) {
      requirePermission(context, "recipes:write");
      const { id } = parseInput(RecipeIdInput, raw);
      await oneSave(async () => {
        const recipe = await storage.transaction((tx) => tx.getRecipe(id));
        if (recipe === null || !isMealRecipe(recipe)) {
          return fail({ code: "recipe_not_found", recipe_id: id });
        }
        await archive(context, recipe);
      });
    },
  };
}
