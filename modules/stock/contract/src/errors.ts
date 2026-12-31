// Stock's refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated union, so
// a UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, MovementId, PackageId, ShelfLifeId, UnknownScanId } from "@gramstock/shared/ids";
import { Permission } from "@gramstock/shared/request-context";

/** Why an amount was refused; the same codes as `AmountErrorCode` in shared/. */
export const AmountReason = z.enum(["not_a_number", "negative_amount", "too_many_decimals", "amount_too_large"]);

export const StockError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission (stock's own, or one a call to another module needs). */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** Only an organiser (the `owner` role) may do this: the household's settings. */
  z.object({ code: z.literal("owner_only") }),
  /** An input failed its schema: `field` is its path ("ids.0", "date"), `reason` the schema's code. */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** An amount field was refused. */
  z.object({ code: z.literal("invalid_amount"), field: z.string(), reason: AmountReason }),
  /** No food with this ID in the household. */
  z.object({ code: z.literal("food_not_found"), food_id: FoodId }),
  /** The food is archived: it can't get new packages or settings. */
  z.object({ code: z.literal("food_archived"), food_id: FoodId }),
  /** Packages belong to products, and this food is a category. */
  z.object({ code: z.literal("not_a_product"), food_id: FoodId }),
  /** A scanned barcode belongs to no product of the household. */
  z.object({ code: z.literal("barcode_not_found"), barcode: z.string() }),
  /** No package with this ID in the household. */
  z.object({ code: z.literal("package_not_found"), package_id: PackageId }),
  /** The package was already scanned or tapped out (D8), so it can't change. */
  z.object({ code: z.literal("package_removed"), package_id: PackageId }),
  /** D5: the package is open already. */
  z.object({ code: z.literal("package_already_open"), package_id: PackageId }),
  /** D6: the package is frozen already. */
  z.object({ code: z.literal("package_already_frozen"), package_id: PackageId }),
  /** D6: the package isn't frozen, so there is nothing to thaw. */
  z.object({ code: z.literal("package_not_frozen"), package_id: PackageId }),
  /** The ID is already used by a different package (a repeat of the same add is fine). */
  z.object({ code: z.literal("package_id_in_use"), package_id: PackageId }),
  /** The ID is already used by a different movement (a repeat of the same action is fine). */
  z.object({ code: z.literal("movement_id_in_use"), movement_id: MovementId }),
  /** D16: the package was opened, frozen, thawed, drawn from or corrected by hand since it was added, so adding it can't be undone. */
  z.object({ code: z.literal("package_changed_since_added"), package_id: PackageId }),
  /** The ID is already used by the scan of another barcode. */
  z.object({ code: z.literal("unknown_scan_id_in_use"), id: UnknownScanId }),
  /** B9a: the food is never kept in stock, so it can't be scanned in, given packages or kept stocked. */
  z.object({ code: z.literal("food_not_stocked"), food_id: FoodId }),
  /** B9a: the food has packages, so it can't be marked "not stocked" until they are gone. */
  z.object({ code: z.literal("food_has_packages"), food_id: FoodId }),
  /** B9: only a category has a minimum in stock. */
  z.object({ code: z.literal("not_a_category"), food_id: FoodId }),
  /** B9a: the category has a minimum, so it can't be marked "not stocked" until that is gone. */
  z.object({ code: z.literal("food_kept_stocked"), food_id: FoodId }),
  /** Rule 6.12: the minimum changed after the caller read it; `current_updated_at` is null if there is none. */
  z.object({ code: z.literal("keep_stocked_changed_since_read"), food_id: FoodId, current_updated_at: Timestamp.nullable() }),
  /** C6: no date was typed and what the product picked has no length for the package's state, so one must be typed. */
  z.object({ code: z.literal("date_required"), product_id: FoodId }),
  /** C1: the product doesn't expire (date type `none`), so a typed date is refused. */
  z.object({ code: z.literal("food_does_not_expire"), product_id: FoodId }),
  /** D1: a loose product (or one with no package size) has no size of its own, so the amount must be given. */
  z.object({ code: z.literal("amount_required"), product_id: FoodId }),
  /** D1: the product has a package size, which is the amount added; no other amount is accepted. */
  z.object({ code: z.literal("amount_not_allowed"), product_id: FoodId }),
  /** D1: the product is not loose and has no package size, so there is no amount to add. */
  z.object({ code: z.literal("package_size_unknown"), product_id: FoodId }),
  /** D18: a package with a fixed size can't hold more than it. */
  z.object({ code: z.literal("amount_exceeds_size"), package_id: PackageId }),
  /** D8: the product has no package to scan out. */
  z.object({ code: z.literal("no_package_to_remove"), product_id: FoodId }),
  /** Rule 6.12: a package changed after the deductions were planned, so they are planned again. */
  z.object({ code: z.literal("package_changed_since_read"), package_id: PackageId, current_updated_at: Timestamp }),
  /** D7a: the package is past its date, and the person wasn't asked whether to use it. */
  z.object({ code: z.literal("package_past_date"), package_id: PackageId, product_id: FoodId }),
  /** D11: a cook can't take more than a package holds. */
  z.object({ code: z.literal("deduction_exceeds_package"), package_id: PackageId }),
  /** This cook's deductions were already applied, and they were not these. */
  z.object({ code: z.literal("cook_applied_differently"), cook_id: CookId }),
  /** F8a: a package the cook drew from has been removed, so the cook can't be undone. */
  z.object({ code: z.literal("cook_package_removed"), package_id: PackageId, product_id: FoodId }),
  /** F8a: the leftovers were drawn from, opened, frozen, thawed, corrected by hand or removed, so the cook can't be undone. */
  z.object({ code: z.literal("cook_leftovers_touched"), package_id: PackageId, product_id: FoodId }),
  /** Rule 6.12: the product's pick changed after the caller read it; `current_updated_at` is null if it has none. */
  z.object({ code: z.literal("shelf_life_changed_since_read"), food_id: FoodId, current_updated_at: Timestamp.nullable() }),
  /** No named shelf life with this ID. */
  z.object({ code: z.literal("shelf_life_not_found"), shelf_life_id: ShelfLifeId }),
  /** The ID is already used by another shelf life (a repeat of the same create is fine). */
  z.object({ code: z.literal("shelf_life_id_in_use"), shelf_life_id: ShelfLifeId }),
  /** Rule 6.12: the shelf life was edited after the caller read it. */
  z.object({ code: z.literal("shelf_life_edited_since_read"), shelf_life_id: ShelfLifeId, current_updated_at: Timestamp }),
  /** C2: another shelf life has this name. `shelf_life_id` is that one. */
  z.object({ code: z.literal("shelf_life_name_taken"), shelf_life_id: ShelfLifeId }),
  /** C2: another shelf life has these values. `shelf_life_id` is that one. */
  z.object({ code: z.literal("shelf_life_values_taken"), shelf_life_id: ShelfLifeId }),
  /** C2: it expires but no length is set. */
  z.object({ code: z.literal("shelf_life_without_length") }),
  /** C2b: products use it, so deleting it needs what they use instead. */
  z.object({ code: z.literal("shelf_life_in_use"), shelf_life_id: ShelfLifeId, products: z.int() }),
  /** Rule 6.12: the household's stock settings changed after the caller read them; null if there were none. */
  z.object({ code: z.literal("settings_changed_since_read"), current_updated_at: Timestamp.nullable() }),
]);
export type StockError = z.infer<typeof StockError>;

/** What stock throws: one `StockError`. */
export class StockFailure extends Error {
  readonly error: StockError;
  constructor(error: StockError) {
    super(error.code);
    this.name = "StockFailure";
    this.error = error;
  }
}
