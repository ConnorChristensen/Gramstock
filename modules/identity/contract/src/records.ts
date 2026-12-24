// The identity tables as Zod schemas (docs/features/a-accounts-and-households/erd.md): what a storage adapter keeps,
// what the module reads back and what travels as JSON. Only the household and its people so far: users,
// credentials, invites and the instance come with sign-in. Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { TimeZone, Timestamp } from "@gramstock/shared/dates";
import { HouseholdId, PersonId, UserId } from "@gramstock/shared/ids";
import { PersonColour } from "@gramstock/shared/person-colour";
import { Locale, Role } from "@gramstock/shared/request-context";
import { normalizeText } from "@gramstock/shared/text";

/** A name as typed: NFC, surrounding space removed, any script (L13). */
function nameText(longest: number) {
  return z
    .string()
    .transform((text) => normalizeText(text).trim())
    .pipe(z.string().min(1).max(longest));
}

export const HouseholdName = nameText(60).brand<"HouseholdName">();
export type HouseholdName = z.infer<typeof HouseholdName>;

/** The name the others in the household see. */
export const PersonName = nameText(40).brand<"PersonName">();
export type PersonName = z.infer<typeof PersonName>;

/** ISO 3166-1 alpha-2, such as `NL`. */
export const CountryCode = z.string().regex(/^[A-Z]{2}$/u, "invalid_country").brand<"CountryCode">();
export type CountryCode = z.infer<typeof CountryCode>;

/** identity_household: one row per instance (A6). */
export const HouseholdRecord = z.object({
  id: HouseholdId,
  name: HouseholdName,
  time_zone: TimeZone,
  /** The default language for text that is the household's and not one person's (L2, L8). */
  locale: Locale,
  country: CountryCode,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type HouseholdRecord = z.infer<typeof HouseholdRecord>;

/** identity_person: a member of the household, with or without a login (A5). */
export const PersonRecord = z.object({
  id: PersonId,
  /** Null for someone without a login. */
  user_id: UserId.nullable(),
  display_name: PersonName,
  colour: PersonColour,
  role: Role,
  /** Set when removed (A2): kept, so that past plans still name them. */
  archived_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PersonRecord = z.infer<typeof PersonRecord>;
