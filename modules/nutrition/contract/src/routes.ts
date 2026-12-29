// The nutrition HTTP API (ERD section 3): one oRPC contract, written before the code, mounted by the host under
// `/nutrition`. Every refusal is a `NutritionError` in the error's `data`, with the HTTP status of its kind.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { NutritionError } from "./errors.ts";
import { NutritionError as NutritionErrorSchema } from "./errors.ts";
import { NutritionEvent } from "./events.ts";
import { ClearFoodGroupInput, FoodGroupView, GetFoodGroupInput, SetFoodGroupInput, FoodNutrition, Gaps, GetFoodNutritionInput, GetFoodValuesInput, GetRecipeNutritionInput, GetTargetsInput, GetTemplateNutritionInput, RecipeNutrition, TemplateNutrition, SetFoodValuesInput, SetTargetsInput, SettingsView, TargetsView, Tracking, UpdateSettingsInput } from "./inputs.ts";
import { FoodValuesWire } from "./wire.ts";

/** The version of the nutrition API and events (semantic versioning; a breaking change needs a new major version). */
export const NUTRITION_CONTRACT_VERSION = "0.10.0";

/** The named refusals of the HTTP API, each carrying a `NutritionError`. */
export const nutritionRefusals = {
  BAD_REQUEST: { status: 400, data: NutritionErrorSchema },
  FORBIDDEN: { status: 403, data: NutritionErrorSchema },
  NOT_FOUND: { status: 404, data: NutritionErrorSchema },
  CONFLICT: { status: 409, data: NutritionErrorSchema },
  REFUSED: { status: 422, data: NutritionErrorSchema },
} as const;

/** Which named refusal carries a `NutritionError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: NutritionError): keyof typeof nutritionRefusals {
  switch (error.code) {
    case "invalid_input":
      return "BAD_REQUEST";
    case "permission_denied":
    case "nutrition_off":
      return "FORBIDDEN";
    case "food_not_found":
    case "person_not_found":
    case "recipe_not_found":
    case "template_not_found":
      return "NOT_FOUND";
    case "changed_since_read":
      return "CONFLICT";
    case "food_is_dish":
    case "value_too_large":
      return "REFUSED";
  }
}

const procedure = oc.errors(nutritionRefusals);
const tags = ["nutrition"];

export const nutritionContract = {
  getSettings: procedure.route({ method: "GET", path: "/settings", tags, summary: "Your own: nutrition on or off, and your energy unit (A4, L5)." }).output(SettingsView),
  updateSettings: procedure
    .route({ method: "PUT", path: "/settings", tags, summary: "Change your own. Refused with changed_since_read if they changed after expected_updated_at." })
    .input(UpdateSettingsInput)
    .output(SettingsView),
  listTracking: procedure.route({ method: "GET", path: "/tracking", tags, summary: "Who in the household has nutrition on (A4)." }).output(Tracking),
  getTargets: procedure.route({ method: "GET", path: "/people/{person_id}/targets", tags, summary: "A person's targets on a day, and how close counts for them (I1)." }).input(GetTargetsInput).output(TargetsView),
  setTargets: procedure
    .route({ method: "PUT", path: "/targets", tags, summary: "Save your own targets and percentages as a whole, from today on. Refused with changed_since_read if your settings changed after expected_updated_at." })
    .input(SetTargetsInput)
    .output(TargetsView),
  getFoodValues: procedure.route({ method: "GET", path: "/foods/{food_id}/values", tags, summary: "A food's own values per 100 g or ml (B3)." }).input(GetFoodValuesInput).output(FoodValuesWire),
  setFoodValues: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/values", tags, summary: "Save a food's values as a whole. Refused with changed_since_read if they changed after expected_updated_at." })
    .input(SetFoodValuesInput)
    .output(FoodValuesWire),
  getFoodNutrition: procedure
    .route({ method: "GET", path: "/foods/{food_id}/nutrition", tags, summary: "A food's figures per 100 g or ml; a category's are a range over the products inside it (B5, B5a)." })
    .input(GetFoodNutritionInput)
    .output(FoodNutrition),
  getRecipeNutrition: procedure
    .route({ method: "GET", path: "/recipes/{recipe_id}/nutrition", tags, summary: "A recipe's figures per 100 g of finished dish, and what makes them a range (E1a, E4, E6)." })
    .input(GetRecipeNutritionInput)
    .output(RecipeNutrition),
  getTemplateNutrition: procedure
    .route({ method: "GET", path: "/templates/{template_id}/nutrition", tags, summary: "One bowl of a template, or a multiple of it, as a range (E12)." })
    .input(GetTemplateNutritionInput)
    .output(TemplateNutrition),
  getFoodGroup: procedure
    .route({ method: "GET", path: "/foods/{food_id}/food-group", tags, summary: "Whether a product or category counts as fruit or vegetables, and who says so (I3)." })
    .input(GetFoodGroupInput)
    .output(FoodGroupView),
  setFoodGroup: procedure
    .route({ method: "PUT", path: "/foods/{food_id}/food-group", tags, summary: "Say it is or isn't. Refused with changed_since_read if the answer changed after expected_updated_at." })
    .input(SetFoodGroupInput)
    .output(FoodGroupView),
  clearFoodGroup: procedure
    .route({ method: "DELETE", path: "/foods/{food_id}/food-group", tags, summary: "Take the answer back (I3)." })
    .input(ClearFoodGroupInput)
    .output(FoodGroupView),
  listGaps: procedure.route({ method: "GET", path: "/gaps", tags, summary: "The products that lack a value, and which (B11)." }).output(Gaps),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(NutritionEvent)),
};
