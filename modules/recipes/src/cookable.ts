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

/** What a line asks for: an ingredient of a recipe, or a food picked for a template's part. */
export type Line = Pick<IngredientRecord, "food_id" | "amount" | "optional">;

type Stock = ReadonlyMap<FoodId, AvailableView>;

function isStocked(stock: Stock, food: FoodId): boolean {
  return stock.get(food)?.status !== "not_stocked";
}

function inStock(stock: Stock, food: FoodId): number {
  const view = stock.get(food);
  return view?.status === "stocked" ? view.amount : 0;
}

/** The lines that draw on stock: those of foods that are stocked (B9a), optional ones only when asked for. */
function drawing(ingredients: readonly Line[], stock: Stock, withOptional: boolean): Line[] {
  return ingredients.filter((ingredient) => (withOptional || !ingredient.optional) && isStocked(stock, ingredient.food_id));
}

function required(ingredients: readonly Line[], stock: Stock): Line[] {
  return drawing(ingredients, stock, false);
}

/** The dishes the batch can reach, each before the dishes it uses. Loops are refused before this is asked. */
function dishesInOrder(ingredients: readonly Line[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock, withOptional: boolean): FoodId[] {
  const seen = new Set<FoodId>();
  const after: FoodId[] = [];
  const visit = (lines: readonly Line[]): void => {
    for (const line of drawing(lines, stock, withOptional)) {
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

/** What a batch asks of one food, the required and the optional part apart. */
export interface Amounts {
  required: number;
  optional: number;
}

export interface Expansion {
  /** What the batch asks of each food that is stocked, over every line and level, in the order first used. */
  readonly total: ReadonlyMap<FoodId, Amounts>;
  /** For a dish there isn't enough of: the part of `total` that is made from its ingredients, not taken from its stock. */
  readonly made: ReadonlyMap<FoodId, Amounts>;
  /** What uses each food: null for the recipe itself, else the dishes it goes into. */
  readonly users: ReadonlyMap<FoodId, ReadonlySet<FoodId | null>>;
}

/**
 * E5: the batch level by level. A dish comes from its own stock first, the required part of it before the
 * optional, and only the rest is made from its ingredients, scaled. What goes into an optional dish is optional.
 */
export function expand(ingredients: readonly Line[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock, withOptional: boolean): Expansion {
  const total = new Map<FoodId, Amounts>();
  const users = new Map<FoodId, Set<FoodId | null>>();
  const add = (food: FoodId, amount: number, optional: boolean, into: FoodId | null): void => {
    const amounts = total.get(food) ?? { required: 0, optional: 0 };
    amounts[optional ? "optional" : "required"] += amount;
    total.set(food, amounts);
    users.set(food, (users.get(food) ?? new Set()).add(into));
  };
  for (const line of drawing(ingredients, stock, withOptional)) {
    add(line.food_id, line.amount, line.optional, null);
  }

  const made = new Map<FoodId, Amounts>();
  for (const food of dishesInOrder(ingredients, dishes, stock, withOptional)) {
    const dish = dishes.get(food);
    const asked = total.get(food);
    if (dish === undefined || asked === undefined) {
      continue;
    }
    const held = inStock(stock, food);
    const rest = { required: Math.max(0, asked.required - held), optional: Math.max(0, asked.optional - Math.max(0, held - asked.required)) };
    if (rest.required + rest.optional === 0) {
      continue;
    }
    made.set(food, rest);
    // Both are whole numbers of thousandths of a gram, as a dish is measured in grams.
    for (const line of drawing(dish.ingredients, stock, withOptional)) {
      if (rest.required > 0) {
        add(line.food_id, scaled(line.amount, Grams.parse(rest.required), dish.finished), line.optional, food);
      }
      if (rest.optional > 0) {
        add(line.food_id, scaled(line.amount, Grams.parse(rest.optional), dish.finished), true, food);
      }
    }
  }
  return { total, made, users };
}

export function checkBatch(ingredients: readonly Line[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): Batch {
  // Optional ingredients don't count (E8).
  const { total, made: rest } = expand(ingredients, dishes, stock, false);
  const need = new Map([...total].map(([food, amounts]) => [food, amounts.required]));
  const takenFrom = new Map([...rest].map(([food, amounts]) => [food, (need.get(food) ?? 0) - amounts.required]));

  const have = share(new Map([...need].map(([food, amount]) => [food, takenFrom.get(food) ?? amount])), stock);
  const short = new Set([...have].filter(([food, amount]) => amount < (takenFrom.get(food) ?? need.get(food) ?? 0)).map(([food]) => food));

  /** The foods that are missing among these lines and what their dishes are made from, in the order used. */
  const missingAmong = (lines: readonly Line[], found = new Set<FoodId>(), visited = new Set<FoodId>()): Set<FoodId> => {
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
