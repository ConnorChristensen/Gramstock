// Stock's calls to the catalog, with the catalog's refusals turned into stock's own codes. Stock reads
// the catalog before it opens its own transaction, so two storages are never open at once.
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import { SHELF_LIFE_SETTING_KEY } from "@gramstock/stock-contract/records";
import type { FoodId } from "@gramstock/shared/ids";
import type { Ancestor } from "@gramstock/shared/inheritance";
import type { RequestContext } from "@gramstock/shared/request-context";
import { fail } from "./support.ts";

/** Runs a catalog call; the refusals stock can explain become stock's codes, any other is passed on. */
export async function viaCatalog<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof CatalogFailure) {
      const refusal = error.error;
      if (refusal.code === "food_not_found") {
        return fail({ code: "food_not_found", food_id: refusal.food_id });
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

/** A food of the catalog, archived or not. */
export function foodOf(catalog: CatalogForStock, context: RequestContext, id: FoodId): Promise<FoodView> {
  return viaCatalog(() => catalog.getFood(context, { id }));
}

/** A product that can get packages: refused if it is a category or archived. */
export async function activeProductOf(
  catalog: CatalogForStock,
  context: RequestContext,
  id: FoodId,
): Promise<Extract<FoodView, { kind: "product" }>> {
  const view = await foodOf(catalog, context, id);
  if (view.kind !== "product") {
    return fail({ code: "not_a_product", food_id: id });
  }
  if (view.food.archived_at !== null) {
    return fail({ code: "food_archived", food_id: id });
  }
  return view;
}

/** What the inheritance rule needs from the catalog for one food: the categories above it, and the household's pick between categories that disagree (B6). */
export interface FoodTree {
  readonly food: FoodId;
  readonly ancestors: readonly Ancestor[];
  readonly choice: FoodId | undefined;
}

export async function treeOf(catalog: CatalogForStock, context: RequestContext, food: FoodId): Promise<FoodTree> {
  const ancestors = await viaCatalog(() => catalog.ancestors(context, { id: food }));
  const choices = await viaCatalog(() => catalog.inheritanceChoices(context, { id: food }));
  const picked = choices.find((choice) => choice.setting_key === SHELF_LIFE_SETTING_KEY);
  return { food, ancestors, choice: picked?.winning_category_id };
}
