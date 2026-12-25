// E12: what stock has for each part of a template today, for its page. A pure calculation. A food is judged as it is
// when a bowl is filled, so the first in the list is the one a plan would most likely pick; but expired packages
// don't count here, as for "cookable now" (E8), and are said apart.
import type { TemplateFoodStock } from "@gramstock/recipes-contract/inputs";
import type { StockOn } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { earliestOf, lotsFor, viewChoices } from "./bowl.ts";
import type { Dish } from "./cookable.ts";
import type { PartToFill } from "./cookable-template.ts";
import type { FoodId, RecipeTemplatePartId } from "@gramstock/shared/ids";

/** The packages that count: all but the expired ones. */
export function notExpired(lots: StockOn["lots"]): StockOn["lots"] {
  return lots.filter((lot) => lot.past_today !== "expired");
}

/** Each part's foods, the best first. Every food is judged by itself, so two parts can both count the same package. */
export function stockForParts(parts: readonly PartToFill[], dishes: ReadonlyMap<FoodId, Dish>, { foods, lots }: StockOn): { id: RecipeTemplatePartId; foods: TemplateFoodStock[] }[] {
  const usable = notExpired(lots);
  const views = viewChoices(parts, dishes, foods, usable);
  const productsOf = new Map(foods.map((view) => [view.food_id, new Set(view.status === "stocked" ? view.holdings.map((holding) => holding.product_id) : [])]));
  return parts.map(({ id }) => ({
    id,
    foods: (views.get(id) ?? []).map((view): TemplateFoodStock => {
      const products = productsOf.get(view.food) ?? new Set<FoodId>();
      const expired = lots.filter((lot) => lot.past_today === "expired" && products.has(lot.product_id));
      const frozen = usable.filter((lot) => lot.frozen && products.has(lot.product_id));
      return {
        food_id: view.food,
        need: view.need,
        in_stock: view.left,
        frozen: sumOf(frozen),
        relies_on: view.relies_on,
        date: view.date,
        past: lotsFor(products, view.need, usable).find((lot) => lot.past_today !== null)?.past_today ?? null,
        missing: [...view.missing],
        expired: expired.length === 0 ? null : { amount: sumOf(expired), date: earliestOf(expired) },
      };
    }),
  }));
}

function sumOf(lots: StockOn["lots"]): Grams {
  return Grams.parse(lots.reduce((sum, lot) => sum + lot.amount, 0));
}
