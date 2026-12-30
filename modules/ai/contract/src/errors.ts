// The ai module's refusals as codes with typed parameters (ERD section 13, rule 1). None carries what was sent or
// answered, or anything of the provider's key.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { Permission } from "@gramstock/shared/request-context";

export const AiError = z.discriminatedUnion("code", [
  z.object({ code: z.literal("permission_denied"), permission: Permission }),
  /** Only an organiser (the `owner` role) may turn AI helpers on or off. */
  z.object({ code: z.literal("owner_only") }),
  z.object({ code: z.literal("invalid_input"), field: z.string(), reason: z.string() }),
  z.object({ code: z.literal("changed_since_read"), current_updated_at: Timestamp.nullable() }),
  /** The household hasn't turned AI helpers on. */
  z.object({ code: z.literal("ai_off") }),
  /** The host has no provider, or the provider refuses its key or model. */
  z.object({ code: z.literal("ai_not_set_up") }),
  /** K7: what was given holds no ingredients or no steps. */
  z.object({ code: z.literal("ai_no_recipe") }),
  /** K7: the provider couldn't open the page a link points to. */
  z.object({ code: z.literal("ai_page_unreadable") }),
  /** The provider couldn't be reached, or failed. */
  z.object({ code: z.literal("ai_unreachable") }),
  z.object({ code: z.literal("ai_rate_limited") }),
  /** The provider refused to answer. */
  z.object({ code: z.literal("ai_declined") }),
  /** The answer wasn't what was asked for; none of it is used. */
  z.object({ code: z.literal("ai_answer_invalid") }),
]);
export type AiError = z.infer<typeof AiError>;

/** What the ai module throws: one `AiError`. */
export class AiFailure extends Error {
  readonly error: AiError;
  constructor(error: AiError) {
    super(error.code);
    this.name = "AiFailure";
    this.error = error;
  }
}
