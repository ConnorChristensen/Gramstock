// A refusal as a message. The APIs send a code with typed parameters (ERD section 13, rule 1); the catalog switch is exhaustive, so a
// new code in the contract does not compile until it has a message here. The form also writes to stock (dates, "not stocked"):
// the few stock and nutrition
// refusals it can meet get a message, and any other is the general one.
import { ORPCError } from "@orpc/client";
import { CatalogError } from "@gramstock/catalog-contract/errors";
import { NutritionError } from "@gramstock/nutrition-contract/errors";
import { StockError } from "@gramstock/stock-contract/errors";
import type { CatalogMessages } from "./messages.ts";

export function catalogErrorOf(error: unknown): CatalogError | null {
  if (!(error instanceof ORPCError)) {
    return null;
  }
  const parsed = CatalogError.safeParse(error.data);
  return parsed.success ? parsed.data : null;
}

function stockErrorOf(error: unknown): StockError | null {
  if (!(error instanceof ORPCError)) {
    return null;
  }
  const parsed = StockError.safeParse(error.data);
  return parsed.success ? parsed.data : null;
}

function nutritionErrorOf(error: unknown): NutritionError | null {
  if (!(error instanceof ORPCError)) {
    return null;
  }
  const parsed = NutritionError.safeParse(error.data);
  return parsed.success ? parsed.data : null;
}

export function errorMessage(t: CatalogMessages, error: unknown): string {
  const refusal = catalogErrorOf(error);
  if (refusal === null) {
    const stock = stockErrorOf(error);
    if (stock?.code === "shelf_life_changed_since_read") {
      return t("error_shelf_life_changed_since_read");
    }
    if (stock?.code === "shelf_life_name_taken") {
      return t("life_name_taken");
    }
    if (stock?.code === "shelf_life_values_taken") {
      return t("error_shelf_life_values_taken");
    }
    if (stock?.code === "shelf_life_not_found") {
      return t("error_shelf_life_not_found");
    }
    if (stock?.code === "keep_stocked_changed_since_read") {
      return t("error_minimum_changed_since_read");
    }
    if (stock?.code === "food_not_stocked" || stock?.code === "food_kept_stocked") {
      return t("error_minimum_not_stocked");
    }
    if (stock?.code === "food_has_packages") {
      return t("error_food_has_packages");
    }
    if (stock?.code === "food_archived") {
      return t("error_food_archived");
    }
    const nutrition = nutritionErrorOf(error);
    if (nutrition?.code === "value_too_large") {
      return t("error_nutrient_too_large", { max: nutrition.max });
    }
    if (nutrition?.code === "nutrition_off") {
      return t("error_nutrition_off");
    }
    return t("error_other");
  }
  switch (refusal.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "invalid_input":
      return t("error_invalid_input", { field: refusal.field });
    case "invalid_amount":
      return t("error_invalid_amount", { field: refusal.field });
    case "food_not_found":
      return t("error_food_not_found");
    case "food_archived":
      return t("error_food_archived");
    case "id_in_use":
      return t("error_id_in_use");
    case "not_a_category":
      return t("error_not_a_category");
    case "not_a_product":
      return t("error_not_a_product");
    case "food_is_dish":
      return t("error_food_is_dish");
    case "food_is_special":
      return t("error_food_is_special");
    case "not_a_dish":
      return t("error_other");
    case "membership_loop":
      return t("error_membership_loop");
    case "settings_changed_since_read":
      return t("error_settings_changed_since_read");
    case "loose_product_has_no_brand":
      return t("error_loose_product_has_no_brand");
    case "product_exists":
      return t("error_product_exists");
    case "barcode_taken":
      return t("error_barcode_taken", { barcode: refusal.barcode });
    case "changed_since_read":
      return t("error_changed_since_read");
    case "not_an_ancestor":
      return t("error_not_an_ancestor");
  }
}
