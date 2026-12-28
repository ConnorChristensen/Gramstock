// C2a: which products are alike by their Open Food Facts categories. A product's categories run from broad to narrow, as
// Open Food Facts lists them, and only the narrowest counts: broader ones give fresh and canned food each other's shelf
// life (docs/decisions/stock.md, "Only the narrowest Open Food Facts category counts").
import type { ExternalRefRecord } from "@gramstock/catalog-contract/records";
import type { FoodId } from "@gramstock/shared/ids";

export function alikeBy(sourceCategories: readonly string[], refs: readonly ExternalRefRecord[]): FoodId[] {
  const narrowest = sourceCategories.at(-1);
  return narrowest === undefined ? [] : [...new Set(refs.filter((ref) => ref.source_categories?.includes(narrowest) === true).map((ref) => ref.food_id))];
}
