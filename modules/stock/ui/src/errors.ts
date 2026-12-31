// A refusal from the stock API as a message. The API sends a code with typed parameters (ERD section 13, rule 1);
// the switch is exhaustive, so a new code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { StockError } from "@gramstock/stock-contract/errors";
import type { StockMessages } from "./messages.ts";

export function stockErrorOf(error: unknown): StockError | null {
  if (!(error instanceof ORPCError)) {
    return null;
  }
  const parsed = StockError.safeParse(error.data);
  return parsed.success ? parsed.data : null;
}

export function errorMessage(t: StockMessages, error: unknown): string {
  const refusal = stockErrorOf(error);
  return refusal === null ? t("error_other") : refusalMessage(t, refusal);
}

export function refusalMessage(t: StockMessages, refusal: StockError): string {
  switch (refusal.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "owner_only":
      return t("error_owner_only");
    case "invalid_input":
      return t("error_invalid_input", { field: refusal.field });
    case "invalid_amount":
      return t("error_invalid_amount", { field: refusal.field });
    case "food_not_found":
      return t("error_food_not_found");
    case "food_archived":
      return t("error_food_archived");
    case "not_a_product":
      return t("error_not_a_product");
    case "barcode_not_found":
      return t("error_barcode_not_found");
    case "package_not_found":
      return t("error_package_not_found");
    case "package_removed":
      return t("error_package_removed");
    case "package_already_open":
      return t("error_package_already_open");
    case "package_already_frozen":
      return t("error_package_already_frozen");
    case "package_not_frozen":
      return t("error_package_not_frozen");
    case "package_id_in_use":
      return t("error_package_id_in_use");
    case "movement_id_in_use":
      return t("error_movement_id_in_use");
    case "package_changed_since_added":
      return t("error_package_changed_since_added");
    case "unknown_scan_id_in_use":
      return t("error_unknown_scan_id_in_use");
    case "food_not_stocked":
      return t("error_food_not_stocked");
    case "food_has_packages":
      return t("error_food_has_packages");
    case "food_kept_stocked":
      return t("error_food_kept_stocked");
    case "not_a_category":
      return t("error_not_a_category");
    case "keep_stocked_changed_since_read":
      return t("error_keep_stocked_changed_since_read");
    case "date_required":
      return t("error_date_required");
    case "food_does_not_expire":
      return t("error_food_does_not_expire");
    case "amount_exceeds_size":
      return t("error_amount_exceeds_size");
    case "amount_required":
      return t("error_amount_required");
    case "amount_not_allowed":
      return t("error_amount_not_allowed");
    case "package_size_unknown":
      return t("error_package_size_unknown");
    case "no_package_to_remove":
      return t("error_no_package_to_remove");
    case "shelf_life_changed_since_read":
      return t("error_shelf_life_changed_since_read");
    case "shelf_life_not_found":
      return t("error_shelf_life_not_found");
    case "shelf_life_id_in_use":
    case "shelf_life_edited_since_read":
      return t("error_shelf_life_changed_since_read");
    case "shelf_life_name_taken":
      return t("error_shelf_life_name_taken");
    case "shelf_life_values_taken":
      return t("error_shelf_life_values_taken");
    case "shelf_life_without_length":
      return t("error_shelf_life_without_length");
    case "shelf_life_in_use":
      return t("error_shelf_life_in_use");
    case "settings_changed_since_read":
      return t("error_settings_changed_since_read");
    case "package_changed_since_read":
      return t("error_package_changed_since_read");
    case "package_past_date":
      return t("error_package_past_date");
    case "deduction_exceeds_package":
      return t("error_deduction_exceeds_package");
    case "cook_applied_differently":
      return t("error_cook_applied_differently");
    case "cook_package_removed":
      return t("error_cook_package_removed");
    case "cook_leftovers_touched":
      return t("error_cook_leftovers_touched");
  }
}
