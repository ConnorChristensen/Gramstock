// The shopping module's refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated
// union, so a UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, ShoppingEntryId } from "@gramstock/shared/ids";
import { Permission } from "@gramstock/shared/request-context";

export const ShoppingError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission. */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** An input failed its schema or a rule about one field: `field` is its path ("free_text", "amount"). */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** An amount field was refused. */
  z.object({ code: z.literal("invalid_amount"), field: z.string(), reason: z.enum(["not_a_number", "negative_amount", "too_many_decimals", "amount_too_large"]) }),
  z.object({ code: z.literal("entry_not_found"), entry_id: ShoppingEntryId }),
  /** The ID already belongs to another entry (a repeat of the same request is fine). */
  z.object({ code: z.literal("id_in_use"), entry_id: ShoppingEntryId }),
  z.object({ code: z.literal("food_not_found"), food_id: FoodId }),
  /** A deleted food (B18) isn't put on the list. */
  z.object({ code: z.literal("food_archived"), food_id: FoodId }),
  /** B9a: a food that is never stocked never goes on the list. */
  z.object({ code: z.literal("food_not_stocked"), food_id: FoodId }),
  /** Rule 6.12: the row changed after the caller read it; `current_updated_at` is its version now. */
  z.object({ code: z.literal("changed_since_read"), entry_id: ShoppingEntryId, current_updated_at: Timestamp }),
]);
export type ShoppingError = z.infer<typeof ShoppingError>;

/** What the shopping module throws: one `ShoppingError`. */
export class ShoppingFailure extends Error {
  readonly error: ShoppingError;
  constructor(error: ShoppingError) {
    super(error.code);
    this.name = "ShoppingFailure";
    this.error = error;
  }
}
