// Recipes' calls to the catalog, with the catalog's refusals turned into recipes codes. The catalog is always
// called outside a recipes transaction, so two storages are never open at once.
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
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
