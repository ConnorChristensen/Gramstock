// Recipes' calls to stock, with stock's refusals turned into recipes codes. Like the catalog, stock is always
// called outside a recipes transaction.
import type { RequestContext } from "@gramstock/shared/request-context";
import type { FoodId } from "@gramstock/shared/ids";
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import { StockFailure } from "@gramstock/stock-contract/errors";
import { fail } from "./support.ts";

/** Runs a stock call; the refusals recipes can explain become its codes, any other is passed on. */
export async function viaStock<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof StockFailure) {
      const refusal = error.error;
      if (refusal.code === "permission_denied") {
        return fail({ code: "permission_denied", permission: refusal.permission });
      }
      if (refusal.code === "food_not_found") {
        return fail({ code: "food_not_found", food_id: refusal.food_id });
      }
      return fail({ code: "stock_refused", refusal });
    }
    throw error;
  }
}

/** E5a: a new dish starts with the leftovers shelf life, if stock is installed. */
export async function giveLeftovers(context: RequestContext, stock: StockForRecipes | undefined, dish: FoodId): Promise<void> {
  if (stock !== undefined) {
    await viaStock(() => stock.setLeftoversShelfLife(context, { food_id: dish }));
  }
}
