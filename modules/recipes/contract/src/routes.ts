// The recipes HTTP API (ERD section 3): one oRPC contract, written before the code, mounted by the host under
// `/recipes`. Every refusal is a `RecipesError` in the error's `data`, with the HTTP status of its kind.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { RecipesError } from "./errors.ts";
import { RecipesError as RecipesErrorSchema } from "./errors.ts";
import { RecipesEvent } from "./events.ts";
import { CheckStockInput, CreateRecipeInput, OutputFoodInput, RecipeCookability, RecipeIdInput, ScaleRecipeInput, UpdateRecipeInput } from "./inputs.ts";
import { RecipeSummaryWire, RecipeViewWire, RecipeWire, ScaledRecipeWire, StockCheckWire } from "./wire.ts";

/** The version of the recipes API and events (semantic versioning; a breaking change needs a new major version). */
export const RECIPES_CONTRACT_VERSION = "0.2.0";

/** The named refusals of the HTTP API, each carrying a `RecipesError`. */
export const recipesRefusals = {
  BAD_REQUEST: { status: 400, data: RecipesErrorSchema },
  FORBIDDEN: { status: 403, data: RecipesErrorSchema },
  NOT_FOUND: { status: 404, data: RecipesErrorSchema },
  CONFLICT: { status: 409, data: RecipesErrorSchema },
  REFUSED: { status: 422, data: RecipesErrorSchema },
} as const;

/** Which named refusal carries a `RecipesError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: RecipesError): keyof typeof recipesRefusals {
  switch (error.code) {
    case "invalid_input":
    case "invalid_amount":
      return "BAD_REQUEST";
    case "permission_denied":
      return "FORBIDDEN";
    case "recipe_not_found":
    case "food_not_found":
      return "NOT_FOUND";
    case "id_in_use":
    case "changed_since_read":
    case "recipe_archived":
    case "food_archived":
      return "CONFLICT";
    case "no_steps":
    case "unknown_step":
    case "recipe_loop":
    case "no_cooking_has_no_finished_weight":
    case "no_finished_weight":
      return "REFUSED";
  }
}

const procedure = oc.errors(recipesRefusals);
const tags = ["recipes"];

export const recipesContract = {
  createRecipe: procedure
    .route({ method: "POST", path: "/", tags, summary: "Create a recipe and its dish in the food list (E1). Repeat-safe: the caller chooses the IDs." })
    .input(CreateRecipeInput)
    .output(RecipeViewWire),
  updateRecipe: procedure
    .route({ method: "PUT", path: "/{id}", tags, summary: "Save a recipe whole. Refused with changed_since_read if it changed after expected_updated_at." })
    .input(UpdateRecipeInput)
    .output(RecipeViewWire),
  archiveRecipe: procedure.route({ method: "POST", path: "/{id}/archive", tags, summary: "Delete a recipe and its dish from the lists (ERD rule 6.3). Repeat-safe." }).input(RecipeIdInput).output(RecipeViewWire),
  getRecipe: procedure.route({ method: "GET", path: "/{id}", tags, summary: "One recipe, deleted or not." }).input(RecipeIdInput).output(RecipeViewWire),
  listRecipes: procedure.route({ method: "GET", path: "/", tags, summary: "Every recipe that isn't deleted, by name." }).output(z.array(RecipeSummaryWire)),
  scaleRecipe: procedure
    .route({ method: "GET", path: "/{id}/scaled", tags, summary: "The amounts for a batch of a target finished weight (E7)." })
    .input(ScaleRecipeInput)
    .output(ScaledRecipeWire),
  cookableRecipes: procedure
    .route({ method: "GET", path: "/cookable", tags, summary: "Which recipes can be cooked from stock, and what each is missing (E8). Null without the stock module." })
    .output(z.array(RecipeCookability).nullable()),
  checkStock: procedure
    .route({ method: "GET", path: "/{id}/stock", tags, summary: "What stock has for each ingredient of a batch (E8). Null without the stock module, for a loop, or with no ingredients." })
    .input(CheckStockInput)
    .output(StockCheckWire.nullable()),
  recipeOfFood: procedure.route({ method: "GET", path: "/by-food/{food_id}", tags, summary: "The recipe whose dish a food is, or null." }).input(OutputFoodInput).output(RecipeWire.nullable()),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(RecipesEvent)),
};
