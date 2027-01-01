// A recipe's figures per 100 g of finished dish (E4), why they can't be calculated (E6), and which generic ingredients
// make them a range (E1a). Worked out on each read.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetRecipeNutritionInput } from "@gramstock/nutrition-contract/inputs";
import type { RangeShare, RecipeNutrition, RecipeProblem } from "@gramstock/nutrition-contract/inputs";
import type { RecipeView } from "@gramstock/recipes-contract/inputs";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { RecipeId } from "@gramstock/shared/ids";
import { eachNutrient, rounded, roundedAll, roundedNumber } from "./calc/figures.ts";
import { EXACT, missingShares, recipeFigures, unknownValues } from "./calc/recipe.ts";
import { viaRecipes } from "./recipes-access.ts";
import { requireTracking } from "./settings.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { linesOf, openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

function problemOf(view: RecipeView): RecipeProblem | null {
  if (view.loop !== null) {
    return { code: "loop", food_ids: [...new Set(view.loop.map((link) => link.food_id))] };
  }
  if (view.recipe.unconverted) {
    const lines = view.ingredients.filter((row) => row.food_id === null || row.amount === null);
    return { code: "unconverted", lines: lines.map((row) => ({ food_id: row.food_id, text: row.original_text })) };
  }
  return view.ingredients.length === 0 || view.finished.weight_g === null ? { code: "no_ingredients" } : null;
}

export function recipeNutritionOperations(deps: TreeDependencies): Pick<Nutrition, "getRecipeNutrition"> {
  const { storage, recipes } = deps;
  return {
    async getRecipeNutrition(context, raw): Promise<RecipeNutrition> {
      requirePermission(context, "nutrition:read");
      const { recipe_id }: { recipe_id: RecipeId } = parseInput(GetRecipeNutritionInput, raw);
      await requireTracking(storage, context);
      if (recipes === null) {
        return fail({ code: "recipe_not_found", recipe_id });
      }
      const view = await viaRecipes(() => recipes.getRecipe(context, { id: recipe_id }));
      const problem = problemOf(view);
      const finished = view.finished.weight_g;
      if (problem !== null || finished === null) {
        return { recipe_id, values: unknownValues(view.recipe.output_food_id), accuracy: EXACT, problem, ranges: [], missing_values: [] };
      }
      // A deleted recipe still says what it held.
      const lines = linesOf({ ...view, recipe: { ...view.recipe, archived_at: null } });
      const tree = openTree(deps, context);
      await tree.load(lines.map((line) => line.food_id));
      const figures = recipeFigures(
        lines.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })),
        toNumber(finished),
        view.finished.estimated,
      );
      const ranges = [...figures.spreads].flatMap(([food_id, spread]): RangeShare[] => {
        const category = tree.category(food_id);
        const food = tree.view(food_id);
        if (category === null || food === undefined) {
          return [];
        }
        return [
          {
            food_id,
            per: food.food.measure,
            energy: rounded(category.values.energy_kcal),
            source: category.sources.energy_kcal,
            products: category.used.filter((product) => product.energy.status === "known").length,
            adds: eachNutrient((code) => roundedNumber(spread[code])),
          },
        ];
      });
      return {
        recipe_id,
        values: roundedAll(figures.values),
        accuracy: figures.accuracy,
        problem: null,
        ranges: ranges.sort((a, b) => b.adds.energy_kcal - a.adds.energy_kcal || (a.food_id < b.food_id ? -1 : 1)),
        missing_values: missingShares(figures.gaps).map(({ food_id, could_add }) => ({ food_id, could_add: eachNutrient((code) => roundedNumber(could_add[code])) })),
      };
    },
  };
}
