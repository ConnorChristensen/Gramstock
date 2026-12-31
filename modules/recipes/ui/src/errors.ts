// A refusal as a message. The APIs send a code with typed parameters (ERD section 13, rule 1); the switch is exhaustive, so a new
// code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { RecipesError } from "@gramstock/recipes-contract/errors";
import type { PasteProblem } from "@gramstock/recipes-contract/inputs";
import type { StockError } from "@gramstock/stock-contract/errors";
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

/** Why stock refused a part of a cook or its undo (F8, F8a); codes a cook can't meet share one message. */
export function stockRefusalMessage(t: RecipesMessages, refusal: StockError, names: Names): string {
  switch (refusal.code) {
    case "permission_denied":
    case "owner_only":
      return t("refused_permission");
    case "package_changed_since_read":
    case "package_removed":
    case "deduction_exceeds_package":
      return t("refused_package_changed");
    case "package_past_date":
      return t("refused_past_date", { name: names.food(refusal.product_id) });
    case "cook_package_removed":
      return t("refused_undo_removed", { name: names.food(refusal.product_id) });
    case "cook_leftovers_touched":
      return t("refused_undo_leftovers");
    case "date_required":
    case "food_does_not_expire":
      return t("refused_cook_stale");
    case "amount_exceeds_size":
    case "shelf_life_edited_since_read":
    case "shelf_life_id_in_use":
    case "shelf_life_in_use":
    case "shelf_life_name_taken":
    case "shelf_life_not_found":
    case "shelf_life_values_taken":
    case "shelf_life_without_length":
    case "amount_not_allowed":
    case "amount_required":
    case "barcode_not_found":
    case "cook_applied_differently":
    case "food_archived":
    case "food_has_packages":
    case "food_kept_stocked":
    case "keep_stocked_changed_since_read":
    case "not_a_category":
    case "food_not_found":
    case "food_not_stocked":
    case "invalid_amount":
    case "invalid_input":
    case "movement_id_in_use":
    case "no_package_to_remove":
    case "not_a_product":
    case "package_already_frozen":
    case "package_already_open":
    case "package_changed_since_added":
    case "package_id_in_use":
    case "package_not_found":
    case "package_not_frozen":
    case "package_size_unknown":
    case "settings_changed_since_read":
    case "shelf_life_changed_since_read":
    case "unknown_scan_id_in_use":
      return t("refused_other");
  }
}

/** Why a paste can't be saved (E9a). */
export function pasteProblemMessage(t: RecipesMessages, problem: PasteProblem): string {
  switch (problem.code) {
    case "too_many_lines":
      return t("paste_too_many_lines", { count: problem.count });
    case "too_many_steps":
      return t("paste_too_many_steps", { count: problem.count });
    case "step_too_long":
      return t("paste_step_too_long", { number: problem.step });
    case "line_too_long":
      return t("paste_line_too_long", { line: problem.text.slice(0, 40) });
  }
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
    case "stock_refused":
      return stockRefusalMessage(t, refusal.refusal, names);
    case "cook_not_found":
      return t("refused_cook_missing");
    case "cook_unfinished":
      return t("refused_cook_unfinished");
    case "eaten_more_than_made":
      return t("refused_eaten");
    case "leftovers_mismatch":
    case "finished_weight_known":
      return t("refused_cook_stale");
    case "recipe_of_meal":
      return t("refused_recipe_of_meal");
    case "not_converted":
      return t("refused_not_converted");
    case "paste_refused":
      return pasteProblemMessage(t, refusal.problem);
    case "meal_refused":
      return t(refusal.reason === "day_too_old" ? "refused_day_too_old" : "refused_meal");
    case "no_steps":
    case "unknown_step":
    case "no_cooking_has_no_finished_weight":
    case "no_finished_weight":
      // The editor's own checks stop these before they are sent.
      return t("refused_other");
    case "template_not_found":
      return t("template_missing");
    case "template_archived":
      return t("refused_template_deleted");
    case "template_changed_since_read":
      return t("refused_template_changed");
    case "no_parts":
    case "too_few_choices":
    case "food_twice_in_part":
    case "not_a_category":
    case "not_in_category":
    case "nothing_ticked":
      // The editor's own checks stop these before they are sent.
      return t("refused_other");
  }
}
