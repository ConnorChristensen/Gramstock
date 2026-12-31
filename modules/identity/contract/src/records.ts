// The identity tables as Zod schemas (docs/features/a-accounts-and-households/erd.md): what a storage adapter keeps,
// what the module reads back and what travels as JSON. Every row has created_at / updated_at (ERD rule 6.4).
import { z } from "zod";
import { TimeZone, Timestamp } from "@gramstock/shared/dates";
import { CredentialId, HouseholdId, InviteId, PersonId, SessionId, UserId } from "@gramstock/shared/ids";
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

/** identity_user: a login. The name it signs in with is its person's. */
export const UserRecord = z.object({
  id: UserId,
  /** The person's language and formats (L1–L3). */
  locale: Locale,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type UserRecord = z.infer<typeof UserRecord>;

/** identity_credential: how a user proves who they are (A1). One per user. */
export const CredentialRecord = z.object({
  id: CredentialId,
  user_id: UserId,
  password_hash: z.string().min(1),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type CredentialRecord = z.infer<typeof CredentialRecord>;

/** identity_session: a device that is signed in (A1). */
export const SessionRecord = z.object({
  id: SessionId,
  user_id: UserId,
  token_hash: z.string().min(1),
  /** Noted at most once a day. */
  last_used_at: Timestamp,
  expires_at: Timestamp,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SessionRecord = z.infer<typeof SessionRecord>;

/** `join` makes a login (A2); `new_password` replaces one's password (A1). */
export const InvitePurpose = z.enum(["join", "new_password"]);
export type InvitePurpose = z.infer<typeof InvitePurpose>;

/** identity_invite: a one-time link. */
export const InviteRecord = z.object({
  id: InviteId,
  /** Null for a link made by the command on the server. */
  invited_by: PersonId.nullable(),
  purpose: InvitePurpose,
  token_hash: z.string().min(1),
  /** Whose login this makes or changes; null to join as someone new. */
  for_person_id: PersonId.nullable(),
  expires_at: Timestamp,
  accepted_at: Timestamp.nullable(),
  withdrawn_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type InviteRecord = z.infer<typeof InviteRecord>;

/** An unused link as an organiser sees it: never its token or hash. */
export const InviteView = InviteRecord.pick({ id: true, invited_by: true, purpose: true, for_person_id: true, expires_at: true, created_at: true });
export type InviteView = z.infer<typeof InviteView>;

/** A link just made: the only time its token is told. */
export const NewInvite = z.object({ invite: InviteView, token: z.string().min(1) });
export type NewInvite = z.infer<typeof NewInvite>;
