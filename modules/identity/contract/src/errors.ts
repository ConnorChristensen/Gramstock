// The identity module's refusals as codes with typed parameters (ERD section 13, rule 1): a Zod discriminated
// union, so a UI `switch` that misses a new code fails to compile. No English sentences cross the contract.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { HouseholdId, InviteId, PersonId } from "@gramstock/shared/ids";
import { Permission } from "@gramstock/shared/request-context";

export const IdentityError = z.discriminatedUnion("code", [
  /** The caller's context lacks the permission. */
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** Only an organiser (the `owner` role) may do this. */
  z.object({ code: z.literal("owner_only") }),
  /** A11: a colour is changed by the person it belongs to. */
  z.object({ code: z.literal("not_your_colour"), person_id: PersonId }),
  /** An input failed its schema or a rule about one field: `field` is its path ("name", "time_zone"). */
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  /** The household hasn't been set up. */
  z.object({ code: z.literal("household_not_found") }),
  z.object({ code: z.literal("person_not_found"), person_id: PersonId }),
  /** The person was removed: they can be read but not changed. */
  z.object({ code: z.literal("person_archived"), person_id: PersonId }),
  /** The ID already belongs to someone or something else (a repeat of the same request is fine). */
  z.object({ code: z.literal("id_in_use"), id: z.union([PersonId, InviteId]) }),
  /** Another current person has this name, capitals ignored. */
  z.object({ code: z.literal("name_in_use"), person_id: PersonId }),
  z.object({ code: z.literal("cannot_remove_self") }),
  /** The household keeps at least one organiser. */
  z.object({ code: z.literal("last_owner"), person_id: PersonId }),
  /** A1: signing in or changing a password. One answer for a wrong name and a wrong password. */
  z.object({ code: z.literal("wrong_credentials") }),
  /** A1: too many tries for this name are waiting their turn. */
  z.object({ code: z.literal("too_many_tries") }),
  /** A2: the link was used, has expired, was withdrawn or replaced, or never was. */
  z.object({ code: z.literal("link_invalid") }),
  z.object({ code: z.literal("invite_not_found"), invite_id: InviteId }),
  /** A link to join was asked for someone who has a login. */
  z.object({ code: z.literal("has_login"), person_id: PersonId }),
  /** A link for a new password was asked for someone without a login. */
  z.object({ code: z.literal("no_login"), person_id: PersonId }),
  /** The session is gone: signed out, expired or ended. */
  z.object({ code: z.literal("not_signed_in") }),
  /** Rule 6.12: the row changed after the caller read it; `current_updated_at` is its version now. */
  z.object({ code: z.literal("changed_since_read"), id: z.union([HouseholdId, PersonId]), current_updated_at: Timestamp }),
]);
export type IdentityError = z.infer<typeof IdentityError>;

/** What the identity module throws: one `IdentityError`. */
export class IdentityFailure extends Error {
  readonly error: IdentityError;
  constructor(error: IdentityError) {
    super(error.code);
    this.name = "IdentityFailure";
    this.error = error;
  }
}
