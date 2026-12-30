// A refusal from the shopping API as a message. The API sends a code with typed parameters (ERD section 13, rule 1);
// the switch is exhaustive, so a new code in the contract does not compile until it has a message here.
import { ORPCError } from "@orpc/client";
import { ShoppingError } from "@gramstock/shopping-contract/errors";
import type { ShoppingMessages } from "./messages.ts";

export function errorMessage(t: ShoppingMessages, error: unknown): string {
  const parsed = error instanceof ORPCError ? ShoppingError.safeParse(error.data) : null;
  return parsed?.success === true ? refusalMessage(t, parsed.data) : t("error_other");
}

function refusalMessage(t: ShoppingMessages, refusal: ShoppingError): string {
  switch (refusal.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "invalid_input":
    case "invalid_amount":
      return t("error_invalid_input");
    case "entry_not_found":
      return t("error_entry_not_found");
    case "id_in_use":
      return t("error_id_in_use");
    case "food_not_found":
      return t("error_food_not_found");
    case "food_archived":
      return t("error_food_archived");
    case "food_not_stocked":
      return t("error_food_not_stocked");
    case "changed_since_read":
      return t("error_changed_since_read");
  }
}
