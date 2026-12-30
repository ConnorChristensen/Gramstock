// The inputs of the shopping operations. IDs are the caller's, so that sending a request again is the same request.
// Amounts are plain numbers in the food's measure; the module checks them and names the refusal.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, ShoppingEntryId } from "@gramstock/shared/ids";
import { FreeText } from "./records.ts";

/** G4: a food with an optional amount, or free text. */
export const AddEntryInput = z.object({
  id: ShoppingEntryId,
  food_id: FoodId.nullable().default(null),
  free_text: FreeText.nullable().default(null),
  amount: z.number().nullable().default(null),
});
export type AddEntryInput = z.input<typeof AddEntryInput>;

/** An entry saved whole: the amount a food's entry should have now, or the words of a free one. */
export const UpdateEntryInput = z.object({
  id: ShoppingEntryId,
  free_text: FreeText.nullable().default(null),
  amount: z.number().nullable().default(null),
  expected_updated_at: Timestamp,
});
export type UpdateEntryInput = z.input<typeof UpdateEntryInput>;

export const EntryIdInput = z.object({ id: ShoppingEntryId });
export type EntryIdInput = z.input<typeof EntryIdInput>;

/** The ticked entries the person saw when they asked, so one ticked meanwhile isn't cleared unseen. */
export const ClearTickedInput = z.object({ ids: z.array(ShoppingEntryId).max(5000) });
export type ClearTickedInput = z.input<typeof ClearTickedInput>;
