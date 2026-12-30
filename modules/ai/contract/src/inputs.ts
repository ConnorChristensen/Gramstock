// The inputs and answers of the ai operations (docs/features/k-ai-helpers/prd.md). Fields are snake_case, as in the ERD.
import { z } from "zod";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId } from "@gramstock/shared/ids";

/** K6: the most lines one request asks about, and the longest line. */
export const MAX_SUGGESTION_LINES = 100;
export const MAX_SUGGESTION_LINE = 500;

/** A pasted ingredient line: one line of text. */
const SuggestionLine = z.string().trim().min(1).max(MAX_SUGGESTION_LINE).regex(/^[^\r\n]*$/u, "one_line");

export const SuggestFoodsInput = z.object({ lines: z.array(SuggestionLine).min(1).max(MAX_SUGGESTION_LINES) });
export type SuggestFoodsInput = z.input<typeof SuggestFoodsInput>;

/** K6: one answer for each line asked about, in the order asked. */
export const FoodSuggestions = z.object({ suggestions: z.array(z.object({ food_id: FoodId.nullable() })) });
export type FoodSuggestions = z.infer<typeof FoodSuggestions>;

/** K6: exactly what a request for these lines would send to the provider, the instructions aside. */
export const SentPreview = z.object({ lines: z.array(z.string()), categories: z.array(z.string()) });
export type SentPreview = z.infer<typeof SentPreview>;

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
