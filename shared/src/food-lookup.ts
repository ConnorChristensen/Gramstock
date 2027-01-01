// The lookup interface for "a food by its name" (ERD section 2, data sources). A source adapter (USDA FoodData Central) implements
// `FoodLookupPort`; the host serves its answer at `GET /lookup/foods?q=`; the food form shows the matches, and the household picks
// one and confirms its values (B4). A source only suggests: nothing here is written to a module.
import { z } from "zod";
import { NutrientCode } from "./nutrient-code.ts";

/** One food of a source, with its values per 100 g. */
export const FoodSuggestion = z.object({
  /** USDA's own ID, remembered with the food (B13). */
  fdc_id: z.int().positive(),
  /** As the source has it, in English. */
  name: z.string().min(1),
  /** The source's food category, such as "Fruits and Fruit Juices". */
  category: z.string().min(1).nullable(),
  /** Per 100 g, in kcal and grams, carbohydrate without fibre, salt as salt (L11). A nutrient that is left out is unknown. */
  values: z.array(z.object({ code: NutrientCode, per_100: z.number().nonnegative() })),
});
export type FoodSuggestion = z.infer<typeof FoodSuggestion>;

/** Why a search gave no answer: the data hasn't been downloaded, the file can't be read, or (in the browser) the host didn't answer. */
export const FoodSearchUnavailableReason = z.enum(["not_downloaded", "unreadable", "network"]);
export type FoodSearchUnavailableReason = z.infer<typeof FoodSearchUnavailableReason>;

export const FoodSearch = z.discriminatedUnion("status", [
  z.object({ status: z.literal("found"), foods: z.array(FoodSuggestion) }),
  z.object({ status: z.literal("unavailable"), reason: FoodSearchUnavailableReason }),
]);
export type FoodSearch = z.infer<typeof FoodSearch>;

export interface FoodLookupPort {
  /** Foods whose name holds every word of `text`, the source's best first. */
  readonly searchFoods: (text: string) => Promise<FoodSearch>;
}

/** The route the host serves the search on. */
export const FOOD_LOOKUP_PATH = "/lookup/foods";
/** The most matches one search answers with. */
export const MAX_FOOD_MATCHES = 20;
