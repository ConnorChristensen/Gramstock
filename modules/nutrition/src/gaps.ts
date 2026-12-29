// B11: which products lack which nutrients, and which food groups are only guessed. Computed on read, never stored.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { CatalogForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { openGroups } from "./group-reader.ts";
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
      // A category has no values of its own to miss, and a dish's come from its recipe.
      const products = (await catalog.listFoods(context)).filter((view) => view.kind === "product" && !view.product.prepared);
      const found = await (await openGroups(deps, context)).of(products.map((view) => view.food.id));
      const unconfirmed = products.map((view) => view.food.id).filter((id) => found.get(id)?.basis === "rule" && found.get(id)?.in_group === true);
      return storage.transaction(async (tx) => {
        const gaps = [];
        for (const { food } of products) {
          const known = new Set((await tx.listValues(food.id)).map((row) => row.nutrient_code));
          const missing = NUTRIENTS.map((nutrient) => nutrient.code).filter((code) => !known.has(code));
          if (missing.length > 0) {
            gaps.push({ food_id: food.id, missing });
          }
        }
        return { gaps, unconfirmed };
      });
    },
  };
}
