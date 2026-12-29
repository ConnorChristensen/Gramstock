// B11: which products lack which nutrients, after their categories' defaults (B5b). Computed on read, never stored.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { CatalogForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { openDefaults } from "./food-defaults.ts";
import { requireTracking } from "./settings.ts";
import { requirePermission } from "./support.ts";

export interface GapDependencies {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
}

export function gapOperations(deps: GapDependencies): Pick<Nutrition, "listGaps"> {
  const { storage, catalog } = deps;
  return {
    async listGaps(context) {
      requirePermission(context, "nutrition:read");
      await requireTracking(storage, context);
      // A category needs no values, and a dish's come from its recipe.
      const products = (await catalog.listFoods(context)).filter((view) => view.kind === "product" && !view.product.prepared);
      const lacking = await storage.transaction(async (tx) => {
        const found = [];
        for (const { food } of products) {
          const known = new Set((await tx.listValues(food.id)).map((row) => row.nutrient_code));
          const missing = NUTRIENTS.map((nutrient) => nutrient.code).filter((code) => !known.has(code));
          if (missing.length > 0) {
            found.push({ food, missing });
          }
        }
        return found;
      });
      const defaults = await openDefaults(deps, context).of(lacking.map(({ food }) => food));
      const gaps = lacking.flatMap(({ food, missing }) => {
        const given = new Set(defaults.get(food.id)?.values.map((value) => value.code));
        const left = missing.filter((code) => !given.has(code));
        return left.length === 0 ? [] : [{ food_id: food.id, missing: left }];
      });
      return { gaps };
    },
  };
}
