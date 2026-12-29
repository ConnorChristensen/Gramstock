// A refusal from the planner API as a message. The API sends a code with typed parameters (ERD section 13, rule 1);
// the switch is exhaustive, so a new code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { PlannerError } from "@gramstock/planner-contract/errors";
import type { PlannerMessages } from "./messages.ts";

export function errorMessage(t: PlannerMessages, error: unknown): string {
  const parsed = error instanceof ORPCError ? PlannerError.safeParse(error.data) : null;
  return parsed?.success === true ? refusalMessage(t, parsed.data) : t("error_other");
}

function refusalMessage(t: PlannerMessages, refusal: PlannerError): string {
  switch (refusal.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "owner_only":
      return t("error_owner_only");
    case "nutrition_off":
      return t("error_nutrition_off");
    case "invalid_input":
      return t("error_invalid_input");
    case "not_set_up":
      return t("error_not_set_up");
    case "slot_not_found":
      return t("error_slot_not_found");
    case "entry_not_found":
      return t("error_entry_not_found");
    case "person_not_found":
      return t("error_person_not_found");
    case "recipe_not_found":
      return t("error_recipe_not_found");
    case "food_not_found":
      return t("error_food_not_found");
    case "batch_not_found":
      return t("error_batch_not_found");
    case "batch_not_earlier":
      return t("error_batch_not_earlier");
    case "batch_in_use":
      return t("error_batch_in_use", { count: refusal.entry_ids.length });
    case "has_meal":
      return t("error_has_meal");
    case "entry_done":
      return t("error_entry_done");
    case "wrong_meal":
      return t("error_wrong_meal");
    case "batch_not_cooked":
      return t("error_batch_not_cooked");
    case "past_date":
      return t("error_past_date");
    case "stock_changed":
      return t("error_stock_changed");
    case "undo_blocked":
      return t("error_undo_blocked");
    case "meal_unfinished":
      return t("error_meal_unfinished");
    case "recipes_refused":
      return refusal.refusal.code === "template_changed_since_read" ? t("error_template_changed") : t("error_bowl");
    case "day_past":
      return t("error_day_past");
    case "day_not_past":
      return t("error_day_not_past");
    case "id_in_use":
      return t("error_id_in_use");
    case "changed_since_read":
      return t("error_changed_since_read");
  }
}
