// The identity HTTP API (ERD section 3): one oRPC contract, written before the code, mounted by the host under
// `/identity`. Every refusal is an `IdentityError` in the error's `data`, with the HTTP status of its kind.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { IdentityError } from "./errors.ts";
import { IdentityError as IdentityErrorSchema } from "./errors.ts";
import { IdentityEvent } from "./events.ts";
import { AddPersonInput, CreateInviteInput, InviteIdInput, ListPeopleInput, PersonIdInput, UpdateHouseholdInput, UpdatePersonInput } from "./inputs.ts";
import { HouseholdRecord, InviteView, NewInvite, PersonRecord } from "./records.ts";

/** The version of the identity API and events (semantic versioning; a breaking change needs a new major version). */
export const IDENTITY_CONTRACT_VERSION = "0.2.0";

/** The named refusals of the HTTP API, each carrying an `IdentityError`. */
export const identityRefusals = {
  BAD_REQUEST: { status: 400, data: IdentityErrorSchema },
  FORBIDDEN: { status: 403, data: IdentityErrorSchema },
  NOT_FOUND: { status: 404, data: IdentityErrorSchema },
  CONFLICT: { status: 409, data: IdentityErrorSchema },
  REFUSED: { status: 422, data: IdentityErrorSchema },
} as const;

/** Which named refusal carries an `IdentityError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: IdentityError): keyof typeof identityRefusals {
  switch (error.code) {
    case "invalid_input":
      return "BAD_REQUEST";
    case "permission_denied":
    case "owner_only":
    case "not_your_colour":
      return "FORBIDDEN";
    case "household_not_found":
    case "person_not_found":
    case "invite_not_found":
    case "link_invalid":
      return "NOT_FOUND";
    case "id_in_use":
    case "person_archived":
    case "name_in_use":
    case "changed_since_read":
      return "CONFLICT";
    case "has_login":
    case "no_login":
      return "CONFLICT";
    case "wrong_credentials":
    case "too_many_tries":
    case "not_signed_in":
    case "cannot_remove_self":
    case "last_owner":
      return "REFUSED";
  }
}

const procedure = oc.errors(identityRefusals);
const tags = ["identity"];

export const identityContract = {
  getHousehold: procedure.route({ method: "GET", path: "/household", tags, summary: "The household (A2)." }).output(HouseholdRecord),
  updateHousehold: procedure
    .route({ method: "PUT", path: "/household", tags, summary: "Change the household's name and time zone. Refused with changed_since_read if it changed after expected_updated_at." })
    .input(UpdateHouseholdInput)
    .output(HouseholdRecord),
  getMe: procedure.route({ method: "GET", path: "/me", tags, summary: "The person asking." }).output(PersonRecord),
  listPeople: procedure
    .route({ method: "GET", path: "/people", tags, summary: "Everyone in the household, removed people only when asked." })
    .input(ListPeopleInput)
    .output(z.array(PersonRecord)),
  getPerson: procedure.route({ method: "GET", path: "/people/{id}", tags, summary: "One person, removed or not." }).input(PersonIdInput).output(PersonRecord),
  addPerson: procedure
    .route({ method: "POST", path: "/people", tags, summary: "Add someone without a login (A5). Repeat-safe: the caller chooses the ID." })
    .input(AddPersonInput)
    .output(PersonRecord),
  updatePerson: procedure
    .route({ method: "PUT", path: "/people/{id}", tags, summary: "Change a person's name or colour (A11). Refused with changed_since_read if they changed after expected_updated_at." })
    .input(UpdatePersonInput)
    .output(PersonRecord),
  archivePerson: procedure.route({ method: "POST", path: "/people/{id}/archive", tags, summary: "Remove a person from the lists (A2, ERD rule 6.3). Repeat-safe." }).input(PersonIdInput).output(PersonRecord),
  listInvites: procedure.route({ method: "GET", path: "/invites", tags, summary: "The unused links (A2). Organisers only." }).output(z.array(InviteView)),
  createInvite: procedure
    .route({ method: "POST", path: "/invites", tags, summary: "Make a link, for someone new, for a person without a login or for a new password. Its token is told only here. With the ID of an unused link, replaces it. Organisers only." })
    .input(CreateInviteInput)
    .output(NewInvite),
  withdrawInvite: procedure.route({ method: "POST", path: "/invites/{id}/withdraw", tags, summary: "Withdraw an unused link. Repeat-safe. Organisers only." }).input(InviteIdInput).output(z.null()),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(IdentityEvent)),
};
