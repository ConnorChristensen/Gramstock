// The ai HTTP API (ERD section 3), mounted by the host under `/ai`. Every refusal is an `AiError` in the error's `data`.
import { oc } from "@orpc/contract";
import { z } from "zod";
import { ListEventsInput } from "@gramstock/shared/events";
import type { AiError } from "./errors.ts";
import { AiError as AiErrorSchema } from "./errors.ts";
import { AiEvent } from "./events.ts";
import { ImportRecipeWithAiInput, RecipeImport, SettingsView, UpdateSettingsInput } from "./inputs.ts";

export const AI_CONTRACT_VERSION = "0.3.0";

export const aiRefusals = {
  BAD_REQUEST: { status: 400, data: AiErrorSchema },
  FORBIDDEN: { status: 403, data: AiErrorSchema },
  CONFLICT: { status: 409, data: AiErrorSchema },
  REFUSED: { status: 422, data: AiErrorSchema },
} as const;

/** Which named refusal carries an `AiError`. A new code fails to compile until it is placed. */
export function refusalNameOf(error: AiError): keyof typeof aiRefusals {
  switch (error.code) {
    case "invalid_input":
      return "BAD_REQUEST";
    case "permission_denied":
    case "owner_only":
      return "FORBIDDEN";
    case "changed_since_read":
      return "CONFLICT";
    case "ai_off":
    case "ai_not_set_up":
    case "ai_unreachable":
    case "ai_rate_limited":
    case "ai_declined":
    case "ai_answer_invalid":
    case "ai_no_recipe":
    case "ai_page_unreadable":
      return "REFUSED";
  }
}

const procedure = oc.errors(aiRefusals);
const tags = ["ai"];

export const aiContract = {
  getSettings: procedure.route({ method: "GET", path: "/settings", tags, summary: "Whether AI helpers are on, and who answers." }).output(SettingsView),
  updateSettings: procedure.route({ method: "PUT", path: "/settings", tags, summary: "Turn AI helpers on or off." }).input(UpdateSettingsInput).output(SettingsView),
  importRecipe: procedure
    .route({ method: "POST", path: "/recipe-imports", tags, summary: "Read and convert a recipe from a text or a link with AI (K7). Stores nothing." })
    .input(ImportRecipeWithAiInput)
    .output(RecipeImport),
  listEvents: procedure
    .route({ method: "GET", path: "/events", tags, summary: "The events after one, oldest first (ERD section 12)." })
    .input(ListEventsInput)
    .output(z.array(AiEvent)),
};
