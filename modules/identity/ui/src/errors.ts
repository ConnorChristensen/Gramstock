// A refusal from the identity API as a message. The API sends a code with typed parameters (ERD section 13, rule 1);
// the switch is exhaustive, so a new code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { IdentityError } from "@gramstock/identity-contract/errors";
import type { IdentityMessages } from "./messages.ts";

export function errorMessage(t: IdentityMessages, error: unknown): string {
  const parsed = error instanceof ORPCError ? IdentityError.safeParse(error.data) : null;
  return parsed?.success === true ? refusalMessage(t, parsed.data) : t("error_other");
}

function refusalMessage(t: IdentityMessages, refusal: IdentityError): string {
  switch (refusal.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "owner_only":
      return t("error_owner_only");
    case "not_your_colour":
      return t("error_not_your_colour");
    case "invalid_input":
      return t("error_invalid_input");
    case "household_not_found":
      return t("error_household_not_found");
    case "person_not_found":
      return t("error_person_not_found");
    case "person_archived":
      return t("error_person_archived");
    case "id_in_use":
      return t("error_id_in_use");
    case "name_in_use":
      return t("error_name_in_use");
    case "cannot_remove_self":
      return t("error_cannot_remove_self");
    case "last_owner":
      return t("error_last_owner");
    case "changed_since_read":
      return t("error_changed_since_read");
    case "wrong_credentials":
      return t("error_wrong_credentials");
    case "too_many_tries":
      return t("error_too_many_tries");
    case "link_invalid":
      return t("error_link_invalid");
    case "invite_not_found":
      return t("error_invite_not_found");
    case "has_login":
      return t("error_has_login");
    case "no_login":
      return t("error_no_login");
    case "not_signed_in":
      return t("error_not_signed_in");
  }
}
