// E8: is there enough in stock to cook a batch? A pure calculation in whole thousandths.
//
// The required amounts are added up per food, over every line and level, so a food used twice is counted once
// against its stock. A dish comes from its own stock first, and only the rest is made from its ingredients,
// level by level (E5). What is left is matched to packages product by product: an exact product has its share
// first, then categories, and a package counted for one food is not there for another. Optional ingredients
// don't count, and a food that is never stocked is always there (B9a).
import type { IngredientRecord } from "@gramstock/recipes-contract/records";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import type { FoodId } from "@gramstock/shared/ids";
import { shareOut } from "@gramstock/shared/share";
import { scaled } from "./weight.ts";

/** A dish that can be made: its recipe's ingredients and what they make. */
export interface Dish {
  readonly ingredients: readonly IngredientRecord[];
  readonly finished: Grams;
}

export interface Batch {
  /** What the batch needs of each food that is stocked, over every line and level. */
  readonly need: ReadonlyMap<FoodId, number>;
  /** How much of that stock covers. For a dish made to cover the rest, what comes out of its own stock. */
  readonly have: ReadonlyMap<FoodId, number>;
  /** The foods there isn't enough of, in the order the recipe uses them. */
  readonly missing: readonly FoodId[];
  /** For each dish there isn't enough of: what is missing to make the rest. */
  readonly made: ReadonlyMap<FoodId, readonly FoodId[]>;
}

type Stock = ReadonlyMap<FoodId, AvailableView>;

function isStocked(stock: Stock, food: FoodId): boolean {
  return stock.get(food)?.status !== "not_stocked";
}

function inStock(stock: Stock, food: FoodId): number {
  const view = stock.get(food);
  return view?.status === "stocked" ? view.amount : 0;
}

function required(ingredients: readonly IngredientRecord[], stock: Stock): IngredientRecord[] {
  return ingredients.filter((ingredient) => !ingredient.optional && isStocked(stock, ingredient.food_id));
}

/** The dishes the batch can reach, each before the dishes it uses. Loops are refused before this is asked. */
function dishesInOrder(ingredients: readonly IngredientRecord[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): FoodId[] {
  const seen = new Set<FoodId>();
  const after: FoodId[] = [];
  const visit = (lines: readonly IngredientRecord[]): void => {
    for (const line of required(lines, stock)) {
      const dish = dishes.get(line.food_id);
      if (dish !== undefined && !seen.has(line.food_id)) {
        seen.add(line.food_id);
        visit(dish.ingredients);
        after.push(line.food_id);
      }
    }
  };
  visit(ingredients);
  return after.reverse();
}

/** How much of each food's need stock covers, one package counted once however many foods could use it. */
function share(need: ReadonlyMap<FoodId, number>, stock: Stock): Map<FoodId, number> {
  const holds = new Map<FoodId, number>();
  const demands = Array.from(need, ([food, wanted]) => {
    const view = stock.get(food);
    const holdings = view?.status === "stocked" ? view.holdings : [];
    for (const holding of holdings) {
      holds.set(holding.product_id, holding.amount);
    }
    const sources = holdings.map((holding) => holding.product_id);
    return { key: food, wanted, sources, products: sources.length, exact: sources.every((product) => product === food) };
  });
  const taken = shareOut(demands, holds);
  return new Map(Array.from(taken, ([food, from]) => [food, [...from.values()].reduce((sum, amount) => sum + amount, 0)]));
}

export function checkBatch(ingredients: readonly IngredientRecord[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): Batch {
  const need = new Map<FoodId, number>();
  const add = (food: FoodId, amount: number) => need.set(food, (need.get(food) ?? 0) + amount);
  for (const line of required(ingredients, stock)) {
    add(line.food_id, line.amount);
  }

  // Dishes from their own stock first; the rest of each joins the needs as its ingredients, scaled.
  const takenFrom = new Map<FoodId, number>();
  for (const food of dishesInOrder(ingredients, dishes, stock)) {
    const dish = dishes.get(food);
    const total = need.get(food) ?? 0;
    const rest = total - inStock(stock, food);
    if (dish === undefined || rest <= 0) {
      continue;
    }
    takenFrom.set(food, total - rest);
    // `rest` is a whole number of thousandths of a gram, as a dish is measured in grams.
    for (const line of required(dish.ingredients, stock)) {
      add(line.food_id, scaled(line.amount, Grams.parse(rest), dish.finished));
    }
  }

  const have = share(new Map([...need].map(([food, amount]) => [food, takenFrom.get(food) ?? amount])), stock);
  const short = new Set([...have].filter(([food, amount]) => amount < (takenFrom.get(food) ?? need.get(food) ?? 0)).map(([food]) => food));

  /** The foods that are missing among these lines and what their dishes are made from, in the order used. */
  const missingAmong = (lines: readonly IngredientRecord[], found = new Set<FoodId>(), visited = new Set<FoodId>()): Set<FoodId> => {
    for (const line of required(lines, stock)) {
      const dish = takenFrom.has(line.food_id) ? dishes.get(line.food_id) : undefined;
      if (dish === undefined) {
        if (short.has(line.food_id)) {
          found.add(line.food_id);
        }
      } else if (!visited.has(line.food_id)) {
        visited.add(line.food_id);
        missingAmong(dish.ingredients, found, visited);
      }
    }
    return found;
  };
  const made = new Map([...takenFrom.keys()].map((food) => [food, [...missingAmong(dishes.get(food)?.ingredients ?? [])]]));
  return { need, have, missing: [...missingAmong(ingredients)], made };
}
