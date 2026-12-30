// What the ai module keeps (docs/features/k-ai-helpers/erd.md): whether the household has turned AI helpers on.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";

/** ai_household_settings: the one row of the one household. */
export const SettingsRecord = z.object({
  enabled: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type SettingsRecord = z.infer<typeof SettingsRecord>;
