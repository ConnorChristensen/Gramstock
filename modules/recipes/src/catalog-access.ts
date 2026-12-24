// Recipes' calls to the catalog, with the catalog's refusals turned into recipes codes. The catalog is always
// called outside a recipes transaction, so two storages are never open at once.
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { fail } from "./support.ts";

/** Runs a catalog call; the refusals recipes can explain become its codes, any other is passed on. */
export async function viaCatalog<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof CatalogFailure) {
      const refusal = error.error;
      if (refusal.code === "food_not_found" || refusal.code === "food_archived") {
        return fail({ code: refusal.code, food_id: refusal.food_id });
      }
      if (refusal.code === "id_in_use") {
        return fail({ code: "id_in_use", id: refusal.food_id });
      }
      if (refusal.code === "invalid_input") {
        return fail({ code: "invalid_input", field: refusal.field, reason: refusal.reason });
      }
      if (refusal.code === "permission_denied") {
        return fail({ code: "permission_denied", permission: refusal.permission });
      }
    }
    throw error;
  }
}

/** The most foods the catalog gives in one call. */
const FOODS_PER_CALL = 5000;

/** The foods with these IDs. One that the catalog doesn't know is left out. */
export async function foodsById(catalog: CatalogForRecipes, context: RequestContext, ids: readonly FoodId[]): Promise<Map<FoodId, FoodView>> {
  const unique = [...new Set(ids)];
  const found = new Map<FoodId, FoodView>();
  for (let start = 0; start < unique.length; start += FOODS_PER_CALL) {
    for (const view of await viaCatalog(() => catalog.getFoods(context, { ids: unique.slice(start, start + FOODS_PER_CALL) }))) {
      found.set(view.food.id, view);
    }
  }
  return found;
}
