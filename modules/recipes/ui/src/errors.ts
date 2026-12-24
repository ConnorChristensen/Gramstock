// A refusal as a message. The APIs send a code with typed parameters (ERD section 13, rule 1); the switch is exhaustive, so a new
// code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { RecipesError } from "@gramstock/recipes-contract/errors";
import type { FoodId, RecipeId } from "@gramstock/shared/ids";
import { loopChain } from "./loop.ts";
import type { RecipesMessages } from "./messages.ts";

export interface Names {
  readonly recipe: (id: RecipeId) => string;
  readonly food: (id: FoodId) => string;
}

export function recipesErrorOf(error: unknown): RecipesError | null {
  if (!(error instanceof ORPCError)) {
    return null;
  }
  const parsed = RecipesError.safeParse(error.data);
  return parsed.success ? parsed.data : null;
}

export function errorMessage(t: RecipesMessages, error: unknown, names: Names): string {
  const refusal = recipesErrorOf(error);
  if (refusal === null) {
    return t("refused_other");
  }
  switch (refusal.code) {
    case "permission_denied":
      return t("refused_permission");
    case "changed_since_read":
      return t("refused_changed");
    case "recipe_archived":
      return t("refused_deleted");
    case "recipe_not_found":
      return t("recipe_missing");
    case "recipe_loop":
      return t("refused_loop", { chain: loopChain(refusal.path, names.recipe) });
    case "food_not_found":
      return t("refused_food_missing");
    case "food_archived":
      return t("refused_food_deleted", { name: names.food(refusal.food_id) });
    case "id_in_use":
      return t("refused_id");
    case "invalid_amount":
      return t("refused_amount");
    case "invalid_input":
      return t("refused_input", { field: refusal.field });
    case "no_steps":
    case "unknown_step":
    case "no_cooking_has_no_finished_weight":
    case "no_finished_weight":
      // The editor's own checks stop these before they are sent.
      return t("refused_other");
  }
}
