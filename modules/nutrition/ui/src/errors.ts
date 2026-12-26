// A refusal as a message. The API sends a code with typed parameters (ERD section 13, rule 1); the switch is
// exhaustive, so a new code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { NutritionError } from "@gramstock/nutrition-contract/errors";
import type { NutritionMessages } from "./messages.ts";

export function errorMessage(t: NutritionMessages, error: unknown): string {
  const refusal = error instanceof ORPCError ? NutritionError.safeParse(error.data) : null;
  if (refusal?.success !== true) {
    return t("error_other");
  }
  switch (refusal.data.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "changed_since_read":
      return t("changed_since_opened");
    case "person_not_found":
      return t("error_person_not_found");
    // The settings' own calls meet none of these.
    case "invalid_input":
    case "nutrition_off":
    case "food_not_found":
    case "food_is_dish":
    case "recipe_not_found":
    case "template_not_found":
    case "value_too_large":
      return t("error_other");
  }
}
