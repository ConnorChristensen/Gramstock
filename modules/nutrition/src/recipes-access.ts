// The recipes module's refusals that a read of figures can meet, as nutrition's own codes.
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { fail } from "./support.ts";

export async function viaRecipes<Result>(ask: () => Promise<Result>): Promise<Result> {
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof RecipesFailure)) {
      throw error;
    }
    const refusal = error.error;
    if (refusal.code === "recipe_not_found") {
      return fail({ code: "recipe_not_found", recipe_id: refusal.recipe_id });
    }
    throw error;
  }
}
