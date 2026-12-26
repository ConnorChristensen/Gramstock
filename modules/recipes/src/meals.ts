// F9: which of a run of meals stock covers. Each meal takes its share of the packages before the next one is
// looked at, by the same rules as "cookable now": a dish comes from its own stock first, then from its
// ingredients, and a product has its share before a category holding it. A pure calculation in whole thousandths.
//
// A meal takes its optional ingredients when they are there, as cooking does (D11), but is never short of one.
// A short meal still takes what there is, so a later meal isn't called covered by food this one would use.
import type { MealCheck } from "@gramstock/recipes-contract/inputs";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import type { FoodId } from "@gramstock/shared/ids";
import { coveredBy, shareOut } from "@gramstock/shared/share";
import { checkBatch, demandOf, expand } from "./cookable.ts";
import type { Dish } from "./cookable.ts";
import type { UsableLine } from "./usable.ts";

/** A batch's ingredients at its size, or one food eaten as it is, or a meal nothing can be said about. */
export type Meal =
  | { readonly id: string; readonly ingredients: readonly UsableLine[] }
  | { readonly id: string; readonly ingredients: null; readonly food_id: FoodId; readonly amount: number }
  | { readonly id: string; readonly unknown: true };

type Stock = ReadonlyMap<FoodId, AvailableView>;

/** The stock as it is once only `left` remains of each product, in the product's own unit. */
function remaining(stock: Stock, left: ReadonlyMap<FoodId, number>): Map<FoodId, AvailableView> {
  return new Map(
    Array.from(stock, ([food, view]): [FoodId, AvailableView] => {
      if (view.status !== "stocked") {
        return [food, view];
      }
      const holdings = view.holdings.map((holding) => {
        const own = left.get(holding.product_id) ?? 0;
        const rate = holding.own_amount === 0 ? 1 : holding.amount / holding.own_amount;
        // With nothing left the rate can't be read from the holding again, and nothing is left to convert.
        return { ...holding, amount: Grams.parse(Math.round(own * rate)), own_amount: Grams.parse(own) };
      });
      return [food, { ...view, holdings, amount: Grams.parse(holdings.reduce((sum, holding) => sum + holding.amount, 0)) }];
    }),
  );
}

/** Takes these amounts of foods out of `left`, and says which of them there wasn't enough of. */
function take(wanted: ReadonlyMap<FoodId, number>, stock: Stock, left: Map<FoodId, number>): Set<FoodId> {
  const demands = Array.from(wanted, ([food, amount]) => demandOf(food, amount, stock.get(food)));
  const short = new Set<FoodId>();
  const taken = shareOut(demands, left);
  for (const demand of demands) {
    const from = taken.get(demand.key) ?? new Map<FoodId, number>();
    for (const [product, amount] of from) {
      left.set(product, (left.get(product) ?? 0) - amount);
    }
    if (coveredBy(demand, from) < demand.wanted && stock.get(demand.key)?.status !== "not_stocked") {
      short.add(demand.key);
    }
  }
  return short;
}

export function checkInOrder(meals: readonly Meal[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): MealCheck[] {
  return runMeals(meals, dishes, stock).checks;
}

/** F14: how much of each product these meals leave. */
export function leftAfter(meals: readonly Meal[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): ReadonlyMap<FoodId, number> {
  return runMeals(meals, dishes, stock).left;
}

function runMeals(meals: readonly Meal[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): { readonly checks: MealCheck[]; readonly left: ReadonlyMap<FoodId, number> } {
  const left = new Map<FoodId, number>();
  for (const view of stock.values()) {
    for (const holding of view.status === "stocked" ? view.holdings : []) {
      left.set(holding.product_id, holding.own_amount);
    }
  }
  const checks = meals.map((meal): MealCheck => {
    if ("unknown" in meal) {
      return { id: meal.id, missing: null };
    }
    const now = remaining(stock, left);
    if (meal.ingredients === null) {
      return { id: meal.id, missing: [...take(new Map([[meal.food_id, meal.amount]]), now, left)] };
    }
    const missing = [...checkBatch(meal.ingredients, dishes, now).missing];
    const { total, made } = expand(meal.ingredients, dishes, now, true);
    // What a dish is made of is taken as its ingredients, not as the dish.
    take(new Map(Array.from(total, ([food, amounts]) => [food, amounts.required + amounts.optional - (made.get(food)?.required ?? 0) - (made.get(food)?.optional ?? 0)])), now, left);
    return { id: meal.id, missing };
  });
  return { checks, left };
}
