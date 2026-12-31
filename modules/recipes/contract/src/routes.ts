// The recipes HTTP API (ERD section 3): one oRPC contract, written before the code, mounted by the host under
// `/recipes`. Every refusal is a `RecipesError` in the error's `data`, with the HTTP status of its kind.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { RecipesError } from "./errors.ts";
import { RecipesError as RecipesErrorSchema } from "./errors.ts";
import { RecipesEvent } from "./events.ts";
import { refusalNameOf as stockRefusalNameOf } from "@gramstock/stock-contract/routes";
import { CheckMealsInput, CheckStockInput, CheckTemplateStockInput, ConvertRecipeInput, CookableNow, CookIdInput, MealCheck, CookRequest, CreateRecipeInput, CreateTemplateInput, ImportRecipeInput, OutputFoodInput, PastedRead, ReadPastedInput, LogMealRequest, PlanCookInput, PlanMealInput, RecipeIdInput, ScaleRecipeInput, TemplateIdInput, TemplateMeal, TemplateMealInput, TemplateView, UndoCheck, UpdateRecipeInput, UpdateTemplateInput } from "./inputs.ts";
import { CookPlanWire, MealPlanWire, CookWire, RecipeSummaryWire, RecipeViewWire, RecipeWire, ScaledRecipeWire, StockCheckWire, TemplateStockWire } from "./wire.ts";

/** The version of the recipes API and events (semantic versioning; a breaking change needs a new major version). */
export const RECIPES_CONTRACT_VERSION = "0.34.0";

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
    case "cook_not_found":
    case "template_not_found":
      return "NOT_FOUND";
    case "id_in_use":
    case "changed_since_read":
    case "recipe_archived":
    case "food_archived":
    case "cook_unfinished":
    case "finished_weight_known":
    case "template_archived":
    case "template_changed_since_read":
      return "CONFLICT";
    case "no_steps":
    case "unknown_step":
    case "recipe_loop":
    case "no_cooking_has_no_finished_weight":
    case "no_finished_weight":
    case "not_converted":
    case "paste_refused":
    case "eaten_more_than_made":
    case "leftovers_mismatch":
    case "meal_refused":
    case "recipe_of_meal":
    case "no_parts":
    case "too_few_choices":
    case "food_twice_in_part":
    case "not_a_category":
    case "not_in_category":
    case "nothing_ticked":
      return "REFUSED";
    case "stock_refused":
      return stockRefusalNameOf(error.refusal);
  }
}

const procedure = oc.errors(recipesRefusals);
const tags = ["recipes"];

export const recipesContract = {
  createRecipe: procedure
    .route({ method: "POST", path: "/", tags, summary: "Create a recipe and its dish in the food list (E1). Repeat-safe: the caller chooses the IDs." })
    .input(CreateRecipeInput)
    .output(RecipeViewWire),
  readPasted: procedure
    .route({ method: "POST", path: "/read-pasted", tags, summary: "What pasted ingredients and steps would become (E9a). Writes nothing." })
    .input(ReadPastedInput)
    .output(PastedRead),
  importRecipe: procedure
    .route({ method: "POST", path: "/import", tags, summary: "Create a recipe from pasted ingredients and steps (E9a). Repeat-safe: the caller chooses the recipe's and dish's IDs." })
    .input(ImportRecipeInput)
    .output(RecipeViewWire),
  updateRecipe: procedure
    .route({ method: "PUT", path: "/{id}", tags, summary: "Save a recipe whole. Refused with changed_since_read if it changed after expected_updated_at." })
    .input(UpdateRecipeInput)
    .output(RecipeViewWire),
  convertRecipe: procedure
    .route({ method: "POST", path: "/{id}/convert", tags, summary: "Save the food and amount of every line, which converts a pasted recipe and verifies an AI one (E9c)." })
    .input(ConvertRecipeInput)
    .output(RecipeViewWire),
  archiveRecipe: procedure.route({ method: "POST", path: "/{id}/archive", tags, summary: "Delete a recipe and its dish from the lists (ERD rule 6.3). Repeat-safe." }).input(RecipeIdInput).output(RecipeViewWire),
  getRecipe: procedure.route({ method: "GET", path: "/{id}", tags, summary: "One recipe, deleted or not." }).input(RecipeIdInput).output(RecipeViewWire),
  listRecipes: procedure.route({ method: "GET", path: "/", tags, summary: "Every recipe that isn't deleted, by name." }).output(z.array(RecipeSummaryWire)),
  scaleRecipe: procedure
    .route({ method: "GET", path: "/{id}/scaled", tags, summary: "The amounts for a batch of a target finished weight (E7)." })
    .input(ScaleRecipeInput)
    .output(ScaledRecipeWire),
  cookableNow: procedure
    .route({ method: "GET", path: "/cookable", tags, summary: "Which recipes and templates can be made from stock, and the foods or parts each is missing (E8, E12). Null without the stock module." })
    .output(CookableNow.nullable()),
  checkStock: procedure
    .route({ method: "GET", path: "/{id}/stock", tags, summary: "What stock has for each ingredient of a batch (E8). Null without the stock module, for a loop, or with no ingredients." })
    .input(CheckStockInput)
    .output(StockCheckWire.nullable()),
  checkMeals: procedure
    .route({ method: "POST", path: "/check-meals", tags, summary: "Which of a run of meals stock covers, each taking its share before the next (F9). Writes nothing. Null without the stock module." })
    .input(CheckMealsInput)
    .output(z.array(MealCheck).nullable()),
  recipeOfFood: procedure.route({ method: "GET", path: "/by-food/{food_id}", tags, summary: "The recipe whose dish a food is, or null." }).input(OutputFoodInput).output(RecipeWire.nullable()),
  createTemplate: procedure
    .route({ method: "POST", path: "/templates", tags, summary: "Create a template (E12). Repeat-safe: the caller chooses the IDs." })
    .input(CreateTemplateInput)
    .output(TemplateView),
  updateTemplate: procedure
    .route({ method: "PUT", path: "/templates/{id}", tags, summary: "Save a template whole. Refused with template_changed_since_read if it changed after expected_updated_at." })
    .input(UpdateTemplateInput)
    .output(TemplateView),
  archiveTemplate: procedure
    .route({ method: "POST", path: "/templates/{id}/archive", tags, summary: "Delete a template from the list (ERD rule 6.3). Repeat-safe." })
    .input(TemplateIdInput)
    .output(TemplateView),
  getTemplate: procedure.route({ method: "GET", path: "/templates/{id}", tags, summary: "One template, deleted or not, and which of its foods have been deleted." }).input(TemplateIdInput).output(TemplateView),
  listTemplates: procedure.route({ method: "GET", path: "/templates", tags, summary: "Every template that isn't deleted, by name." }).output(z.array(TemplateView)),
  checkTemplateStock: procedure
    .route({ method: "GET", path: "/templates/{id}/stock", tags, summary: "What stock has today of each food a template may use, for a multiple of one person's bowl (E12). Null without the stock module." })
    .input(CheckTemplateStockInput)
    .output(TemplateStockWire.nullable()),
  templateMeal: procedure
    .route({ method: "POST", path: "/templates/{id}/meal", tags, summary: "What logging a meal from a template asks: for each group, the foods to choose from (F15). Changes nothing." })
    .input(TemplateMealInput)
    .output(TemplateMeal),
  planCook: procedure
    .route({ method: "POST", path: "/{id}/cook-plan", tags, summary: "What cooking a batch would use and take from stock, for the person to confirm (F8, E5). Changes nothing." })
    .input(PlanCookInput)
    .output(CookPlanWire),
  planMeal: procedure
    .route({ method: "POST", path: "/meal-plan", tags, summary: "What taking the foods of a meal without a recipe would take from stock (F15). Changes nothing." })
    .input(PlanMealInput)
    .output(MealPlanWire),
  logMeal: procedure
    .route({ method: "POST", path: "/meals", tags, summary: "Log a meal by name or from a template: make its own recipe, cook it and put it on the plan (F15). The host's workflow: repeat-safe by id." })
    .input(LogMealRequest)
    .output(CookWire),
  cookRecipe: procedure
    .route({ method: "POST", path: "/cooks", tags, summary: "Take from stock, record the cook and keep the leftovers (F8, D11, D12). The host's workflow: repeat-safe by id." })
    .input(CookRequest)
    .output(CookWire),
  getCook: procedure.route({ method: "GET", path: "/cooks/{cook_id}", tags, summary: "One cook, undone or not." }).input(CookIdInput).output(CookWire),
  checkUndo: procedure.route({ method: "GET", path: "/cooks/{cook_id}/undo", tags, summary: "Why a cook can't be undone, if it can't (F8a)." }).input(CookIdInput).output(UndoCheck),
  undoCook: procedure.route({ method: "POST", path: "/cooks/{cook_id}/undo", tags, summary: "Put stock back and mark the cook undone, or refuse with the reason (F8a). Repeat-safe." }).input(CookIdInput).output(CookWire),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(RecipesEvent)),
};
