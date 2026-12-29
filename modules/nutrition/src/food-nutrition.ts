// The figures of any food per 100 g or ml (B5, B5a, E4): a product's own and its categories' defaults (B5b), the range over what a category holds, or a
// dish's from its recipe. Worked out on each read, never stored (ERD rule 6.9).
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetFoodNutritionInput } from "@gramstock/nutrition-contract/inputs";
import type { FoodNutrition } from "@gramstock/nutrition-contract/inputs";
import { rounded, roundedAll } from "./calc/figures.ts";
import { requireTracking } from "./settings.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

export function foodNutritionOperations(deps: TreeDependencies): Pick<Nutrition, "getFoodNutrition"> {
  const { storage, stock } = deps;
  return {
    async getFoodNutrition(context, raw): Promise<FoodNutrition> {
      requirePermission(context, "nutrition:read");
      const { food_id } = parseInput(GetFoodNutritionInput, raw);
      await requireTracking(storage, context);
      const tree = openTree(deps, context);
      await tree.load([food_id]);
      const view = tree.view(food_id);
      if (view === undefined) {
        return fail({ code: "food_not_found", food_id });
      }
      const figures = tree.figures(food_id);
      const answer = { food_id, per: view.food.measure, values: roundedAll(figures.values), accuracy: figures.accuracy };
      const category = tree.category(food_id);
      if (category === null) {
        return { ...answer, basis: { kind: view.kind === "product" && view.product.prepared ? "recipe" : "product" } };
      }
      return {
        ...answer,
        basis: {
          kind: "category",
          sources: category.sources,
          listed: category.members.length,
          in_stock: stock === null ? null : category.members.filter((member) => member.in_stock).length,
          used: category.used.map((product) => ({ ...product, energy: rounded(product.energy) })),
          left_out: [...category.left_out],
          assumed_density: [...category.assumed_density],
          on_defaults: [...category.on_defaults],
          all_on_its_defaults: category.all_on_its_defaults,
        },
      };
    },
  };
}
