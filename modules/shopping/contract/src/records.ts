// The shopping table as a Zod schema (docs/features/g-shopping/erd.md): what a storage adapter keeps and what the
// module reads back. Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, PersonId, ShoppingEntryId } from "@gramstock/shared/ids";
import { normalizeText } from "@gramstock/shared/text";

/** G4: what isn't a food, as typed: NFC, surrounding space removed, any script (L13). */
export const FreeText = z
  .string()
  .transform((text) => normalizeText(text).trim())
  .pipe(z.string().min(1).max(200))
  .brand<"FreeText">();
export type FreeText = z.infer<typeof FreeText>;

/** Who or what put an entry on the list: a person, the week plan (G2) or a keep-stocked minimum (G3). */
export const EntryOrigin = z.enum(["manual", "plan", "keep_stocked"]);
export type EntryOrigin = z.infer<typeof EntryOrigin>;

/** An amount in thousandths of the food's measure. */
export const EntryAmount = z.union([Grams, Millilitres]);
export type EntryAmount = z.infer<typeof EntryAmount>;

/** shopping_entry. Exactly one of `food_id` and `free_text` is set. */
export const EntryRecord = z.object({
  id: ShoppingEntryId,
  /** A product or a category ("Chocolate, any"). */
  food_id: FoodId.nullable(),
  free_text: FreeText.nullable(),
  /** In the food's measure. Null when none was given, and for free text. */
  amount: EntryAmount.nullable(),
  /** How many packages that is, when known. */
  packages: z.int().min(1).nullable(),
  origin: EntryOrigin,
  added_by: PersonId.nullable(),
  /** Set while ticked. */
  checked_at: Timestamp.nullable(),
  checked_by: PersonId.nullable(),
  /** Set once moved into stock (G5): the entry is no longer on the list. */
  put_away_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type EntryRecord = z.infer<typeof EntryRecord>;
