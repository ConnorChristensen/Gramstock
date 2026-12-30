// The ai operations as other code sees them (ERD section 3). AI only reads and suggests (K): nothing here writes to
// another module. Reads need `ai:read`, changing the settings `ai:write`.
import type { ListEventsInput } from "@gramstock/shared/events";
import type { StopSignal } from "./provider.ts";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { AiEvent } from "./events.ts";
import type { ImportRecipeWithAiInput, RecipeImport, SettingsView, UpdateSettingsInput } from "./inputs.ts";

export interface Ai {
  getSettings(context: RequestContext): Promise<SettingsView>;
  /** Turns AI helpers on or off; organisers only. Refused with `changed_since_read` if it changed after `expected_updated_at`. */
  updateSettings(context: RequestContext, input: UpdateSettingsInput): Promise<SettingsView>;
  /**
   * K7: reads and converts a recipe out of a text or the page a link points to, and stores nothing. Needs AI helpers to be on and `ai:read`,
   * `catalog:read` and `recipes:read`. `signal` stops it.
   */
  importRecipe(context: RequestContext, input: ImportRecipeWithAiInput, signal?: StopSignal): Promise<RecipeImport>;
  listEvents(context: RequestContext, input: ListEventsInput): Promise<AiEvent[]>;
}
