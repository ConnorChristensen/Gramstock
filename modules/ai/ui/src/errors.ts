// A refusal from the ai API as a message. The switch is exhaustive, so a new code in the contract does not compile
// until it has a message here.
import { ORPCError } from "@orpc/client";
import { AiError } from "@gramstock/ai-contract/errors";
import type { AiMessages } from "./messages.ts";

export function errorMessage(t: AiMessages, error: unknown): string {
  const parsed = error instanceof ORPCError ? AiError.safeParse(error.data) : null;
  return parsed?.success === true ? refusalMessage(t, parsed.data) : t("error_other");
}

function refusalMessage(t: AiMessages, refusal: AiError): string {
  switch (refusal.code) {
    case "permission_denied":
      return t("error_permission_denied");
    case "owner_only":
      return t("error_owner_only");
    case "invalid_input":
      return t("error_other");
    case "changed_since_read":
      return t("error_changed_since_read");
    case "ai_off":
      return t("error_ai_off");
    case "ai_not_set_up":
      return t("error_ai_not_set_up");
    case "ai_no_recipe":
      return t("error_ai_no_recipe");
    case "ai_page_unreadable":
      return t("error_ai_page_unreadable");
    case "ai_unreachable":
      return t("error_ai_unreachable");
    case "ai_rate_limited":
      return t("error_ai_rate_limited");
    case "ai_declined":
      return t("error_ai_declined");
    case "ai_answer_invalid":
      return t("error_ai_answer_invalid");
  }
}
