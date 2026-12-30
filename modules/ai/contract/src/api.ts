// The ai operations as other code sees them (ERD section 3). AI only reads and suggests (K): nothing here writes to
// another module. Reads need `ai:read`, changing the settings `ai:write`.
import type { ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { AiEvent } from "./events.ts";
import type { SettingsView, UpdateSettingsInput } from "./inputs.ts";

export interface Ai {
  getSettings(context: RequestContext): Promise<SettingsView>;
  /** Turns AI helpers on or off; organisers only. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateSettings(context: RequestContext, input: UpdateSettingsInput): Promise<SettingsView>;
  listEvents(context: RequestContext, input: ListEventsInput): Promise<AiEvent[]>;
}
