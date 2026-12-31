// Asks the host for USDA foods by name (B4). The answer is checked with the shared schema where it arrives (ERD section 11);
// anything else, or no answer, is "unavailable".
import { FOOD_LOOKUP_PATH, FoodSearch } from "@gramstock/shared/food-lookup";
import { signedFetch } from "../session.ts";

export async function searchFoods(baseUrl: string, text: string): Promise<FoodSearch> {
  try {
    const response = await signedFetch(`${baseUrl}${FOOD_LOOKUP_PATH}?q=${encodeURIComponent(text)}`);
    const parsed = FoodSearch.safeParse(await response.json());
    return parsed.success ? parsed.data : { status: "unavailable", reason: "network" };
  } catch {
    return { status: "unavailable", reason: "network" };
  }
}
