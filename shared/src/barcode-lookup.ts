// The lookup interface for "a product by its barcode" (ERD section 2, data sources). A source adapter (Open Food Facts) implements
// `BarcodeLookupPort`; the host serves its answer at `GET /lookup/barcode/{barcode}`; the web app passes it to the food form, which
// shows it as a suggestion the household confirms (D3). A source only suggests: nothing here is written to a module.
import { z } from "zod";
import { Measure } from "./amounts/shared.ts";
import { NutrientCode } from "./nutrient-code.ts";

/** What a product's label says, per 100 g or ml (B3). Only values from a label or another named source, never a source's own estimate. */
export const SuggestedNutrition = z.object({
  /** The measure the values are per 100 of. */
  per: Measure,
  /** In kcal and grams, carbohydrate without fibre, salt as salt (L11). A nutrient that is left out is unknown. */
  values: z.array(z.object({ code: NutrientCode, per_100: z.number().nonnegative() })),
  /** The source's carbohydrate when it can't be told whether fibre is in it, so a person checks the pack; it is not among `values`. */
  carbohydrate_unclear: z.number().nonnegative().nullable(),
});
export type SuggestedNutrition = z.infer<typeof SuggestedNutrition>;

/** What a source knows about one product. Every field but the barcode may be missing: volunteers fill these in, and nothing is guessed. */
export const ProductSuggestion = z.object({
  barcode: z.string().min(1),
  /** The name in the household's language when the source has one (L10), otherwise in the language the source gives. */
  name: z.string().min(1).nullable(),
  /** The language of `name` as a language code (`nl`), null when the source does not say. The form marks a name that is not the household's. */
  name_language: z.string().min(1).nullable(),
  brand: z.string().min(1).nullable(),
  /** The package size and the measure it is in. Both or neither: a size in units other than g and ml is left out. */
  measure: Measure.nullable(),
  package_size: z.number().positive().nullable(),
  /** The source's category codes (Open Food Facts' `en:chocolate-spreads`), language-neutral, for suggesting categories later (D3, C3). */
  category_tags: z.array(z.string().min(1)),
  /** Null when the source has no usable values. */
  nutrition: SuggestedNutrition.nullable(),
});
export type ProductSuggestion = z.infer<typeof ProductSuggestion>;

/** Why a lookup gave no answer: the source can't be reached, answered with something unexpected, is busy, or the person declined to ask it (the development confirmation). A code, never a sentence. */
export const LookupUnavailableReason = z.enum(["network", "busy", "invalid_response", "source_error", "declined"]);
export type LookupUnavailableReason = z.infer<typeof LookupUnavailableReason>;

export const BarcodeLookup = z.discriminatedUnion("status", [
  z.object({ status: z.literal("found"), product: ProductSuggestion }),
  z.object({ status: z.literal("not_found") }),
  z.object({ status: z.literal("unavailable"), reason: LookupUnavailableReason }),
]);
export type BarcodeLookup = z.infer<typeof BarcodeLookup>;

export interface BarcodeLookupPort {
  /** `language` is the household's language code (`nl`), for choosing the name. */
  readonly lookupBarcode: (barcode: string, language: string) => Promise<BarcodeLookup>;
}

/** The route the host serves the lookup on. */
export const BARCODE_LOOKUP_PATH = "/lookup/barcode";
