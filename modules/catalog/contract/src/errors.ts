// The catalog's refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated
// union, so a UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId } from "@gramstock/shared/ids";
import { Permission } from "@gramstock/shared/request-context";
import { Barcode, SettingKey } from "./records.ts";

/** Why an amount was refused; the same codes as `AmountErrorCode` in shared/. */
export const AmountReason = z.enum(["not_a_number", "negative_amount", "too_many_decimals", "amount_too_large"]);

export const CatalogError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission. */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** An input failed its schema: `field` is its path ("name", "parents.0.id"), `reason` the schema's code. */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** An amount field was refused. */
  z.object({ code: z.literal("invalid_amount"), field: z.string(), reason: AmountReason }),
  /** No food with this ID in the household. */
  z.object({ code: z.literal("food_not_found"), food_id: FoodId }),
  /** The food is archived: it can be read but not changed or added to. */
  z.object({ code: z.literal("food_archived"), food_id: FoodId }),
  /** The ID is already used by a different food (a repeat of the same create is fine). */
  z.object({ code: z.literal("id_in_use"), food_id: FoodId }),
  /** The food must be a category (B2) and isn't. */
  z.object({ code: z.literal("not_a_category"), food_id: FoodId }),
  /** The food must be a product and isn't. */
  z.object({ code: z.literal("not_a_product"), food_id: FoodId }),
  /** The food is a recipe's dish: it is renamed and deleted only from its recipe (B17, B18). */
  z.object({ code: z.literal("food_is_dish"), food_id: FoodId }),
  /** B20: a special category can be renamed, not deleted. */
  z.object({ code: z.literal("food_is_special"), food_id: FoodId }),
  /** The operation is for a recipe's dish, and the food isn't one. */
  z.object({ code: z.literal("not_a_dish"), food_id: FoodId }),
  /** B2: the edge would put a category inside itself, directly or through other categories. */
  z.object({ code: z.literal("membership_loop"), category_id: FoodId, member_id: FoodId }),
  /** B4: a loose product has no brand (it may have barcodes: a shop can label loose goods). */
  z.object({ code: z.literal("loose_product_has_no_brand"), food_id: FoodId }),
  /** B15: another product has this name, brand, package size and measure (a loose one: this name). `product_id` is that one. */
  z.object({ code: z.literal("product_exists"), product_id: FoodId }),
  /** B3: the barcode already belongs to another product in the household. */
  z.object({ code: z.literal("barcode_taken"), barcode: Barcode, product_id: FoodId }),
  /** Rule 6.12: the row changed after the caller read it; `current_updated_at` is its version now. */
  z.object({ code: z.literal("changed_since_read"), food_id: FoodId, current_updated_at: Timestamp }),
  /** Rule 6.12: the person's catalog settings changed after the caller read them; null if there were none. */
  z.object({ code: z.literal("settings_changed_since_read"), current_updated_at: Timestamp.nullable() }),
  /** B6: the picked category is not above the food in the tree. */
  z.object({ code: z.literal("not_an_ancestor"), food_id: FoodId, category_id: FoodId, setting_key: SettingKey }),
]);
export type CatalogError = z.infer<typeof CatalogError>;

/** What the catalog throws: one `CatalogError`. */
export class CatalogFailure extends Error {
  readonly error: CatalogError;
  constructor(error: CatalogError) {
    super(error.code);
    this.name = "CatalogFailure";
    this.error = error;
  }
}
