// The ai events (ERD section 12).
import { z } from "zod";
import { EventData, eventSchema } from "@gramstock/shared/events";

export const AiEvent = z.discriminatedUnion("type", [eventSchema("ai", "ai.settings.changed", z.literal("settings"), EventData)]);
export type AiEvent = z.infer<typeof AiEvent>;

export type AiEventDraft = Pick<AiEvent, "type" | "subject" | "data">;
