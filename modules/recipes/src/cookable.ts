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

/**
 * Gives each food as much as it can of the products it may draw on, earlier foods first. A later food may
 * move an earlier one to another of its products, but never takes away from its total, so overlapping
 * categories are matched as well as they can be.
 */
function share(need: ReadonlyMap<FoodId, number>, stock: Stock): Map<FoodId, number> {
  const left = new Map<FoodId, number>();
  const sources = new Map<FoodId, FoodId[]>();
  for (const food of need.keys()) {
    const view = stock.get(food);
    const holdings = view?.status === "stocked" ? view.holdings : [];
    sources.set(food, holdings.map((holding) => holding.product_id));
    for (const holding of holdings) {
      left.set(holding.product_id, holding.amount);
    }
  }
  /** What each product has given to each food. */
  const given = new Map<FoodId, Map<FoodId, number>>();
  const have = new Map<FoodId, number>();
  const move = (product: FoodId, food: FoodId, amount: number): void => {
    const to = given.get(product) ?? new Map<FoodId, number>();
    to.set(food, (to.get(food) ?? 0) + amount);
    given.set(product, to);
  };

  /** A way to get more to `start`: through products held by others, to one with something left. */
  const path = (start: FoodId): { food: FoodId; product: FoodId }[] | null => {
    const paths = new Map<FoodId, { food: FoodId; product: FoodId }[]>([[start, []]]);
    const tried = new Set<FoodId>();
    for (const [food, steps] of paths) {
      for (const product of sources.get(food) ?? []) {
        if (tried.has(product)) {
          continue;
        }
        tried.add(product);
        const next = [...steps, { food, product }];
        if ((left.get(product) ?? 0) > 0) {
          return next;
        }
        for (const [holder, amount] of given.get(product) ?? []) {
          if (amount > 0 && !paths.has(holder)) {
            paths.set(holder, next);
          }
        }
      }
    }
    return null;
  };

  const exact = (food: FoodId) => (sources.get(food) ?? []).every((product) => product === food);
  const order = [...need.keys()].sort((a, b) => Number(exact(b)) - Number(exact(a)) || (sources.get(a)?.length ?? 0) - (sources.get(b)?.length ?? 0));
  for (const food of order) {
    const wanted = need.get(food) ?? 0;
    let got = 0;
    for (let found = path(food); got < wanted && found !== null; found = path(food)) {
      const end = found.at(-1);
      if (end === undefined) {
        break;
      }
      // What can travel the whole way: what is wanted, what is left at the end, and what each holder along it has to give up.
      let amount = Math.min(wanted - got, left.get(end.product) ?? 0);
      for (const [index, step] of found.entries()) {
        const previous = found[index - 1];
        if (previous !== undefined) {
          amount = Math.min(amount, given.get(previous.product)?.get(step.food) ?? 0);
        }
      }
      left.set(end.product, (left.get(end.product) ?? 0) - amount);
      for (const [index, step] of found.entries()) {
        const previous = found[index - 1];
        if (previous !== undefined) {
          move(previous.product, step.food, -amount);
        }
        move(step.product, step.food, amount);
      }
      got += amount;
    }
    have.set(food, got);
  }
  return have;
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
