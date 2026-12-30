// The inputs and answers of the ai operations (docs/features/k-ai-helpers/prd.md). Fields are snake_case, as in the ERD.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";

/** Who the host has set up to answer. */
export const ProviderInfo = z.object({ name: z.string(), model: z.string() });
export type ProviderInfo = z.infer<typeof ProviderInfo>;

export const SettingsView = z.object({
  /** Off until the household turns it on. */
  enabled: z.boolean(),
  /** Null when the host has no provider set up. */
  provider: ProviderInfo.nullable(),
  /** Null while nothing was ever saved. */
  updated_at: Timestamp.nullable(),
});
export type SettingsView = z.infer<typeof SettingsView>;

export const UpdateSettingsInput = z.object({
  enabled: z.boolean(),
  /** The `updated_at` read, null if none was (ERD rule 6.12). */
  expected_updated_at: Timestamp.nullable(),
});
export type UpdateSettingsInput = z.input<typeof UpdateSettingsInput>;
