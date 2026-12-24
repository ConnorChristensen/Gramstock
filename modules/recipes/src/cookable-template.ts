// E8, E12: which parts of a template can't be filled from stock, for one person's bowl. A pure calculation.
//
// A part takes as many of its foods as it asks for, each from products the part's other foods don't use. Whether
// a set of foods is covered is asked of `checkBatch`, so packages are shared, and dishes made, as for a recipe.
// Which foods to take is a search: parts can compete for the same stock, and the first choice that fits one may
// leave another short. Needing more never makes a batch easier to cover, so a set that isn't covered is given up
// at once with everything that would add to it.
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { FoodId, newId } from "@gramstock/shared/ids";
import type { RecipeTemplatePartId } from "@gramstock/shared/ids";
import { checkBatch } from "./cookable.ts";
import type { Dish } from "./cookable.ts";

/** A part that isn't optional. */
export interface PartToFill {
  readonly id: RecipeTemplatePartId;
  /** How many different choices it takes. */
  readonly picks: number;
  /** What it may use, with one person's amount in whole thousandths. */
  readonly choices: readonly Choice[];
}

export interface Choice {
  readonly food: FoodId;
  readonly amount: Grams;
}

type Stock = ReadonlyMap<FoodId, AvailableView>;

/** A choice taken for a part, and the products it must leave to the part's other choices. */
interface Taken {
  readonly part: RecipeTemplatePartId;
  readonly choice: Choice;
  readonly leaves: ReadonlySet<FoodId>;
}

/** A part still to be filled, with only the choices that stock covers by themselves. */
interface OpenPart {
  readonly id: RecipeTemplatePartId;
  readonly picks: number;
  readonly choices: readonly Choice[];
}

/** The most sets of foods held against stock for one template. */
export const MAX_TRIES = 2_000;

function productsOf(stock: Stock, food: FoodId): FoodId[] {
  const view = stock.get(food);
  return view?.status === "stocked" ? view.holdings.map((holding) => holding.product_id) : [];
}

/** Every product a food could draw on, through a dish's ingredients too. */
function reachOf(food: FoodId, dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): Set<FoodId> {
  const products = new Set<FoodId>();
  const foods = new Set([food]);
  // A Set is iterated in insertion order, foods added on the way included.
  for (const next of foods) {
    for (const product of productsOf(stock, next)) {
      products.add(product);
    }
    for (const line of dishes.get(next)?.ingredients ?? []) {
      if (!line.optional) {
        foods.add(line.food_id);
      }
    }
  }
  return products;
}

function covers(picks: readonly Taken[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock): boolean {
  let views = stock;
  const lines = picks.map(({ choice, leaves }) => {
    const view = stock.get(choice.food);
    if (leaves.size === 0 || view?.status !== "stocked") {
      return { food_id: choice.food, amount: choice.amount, optional: false };
    }
    // The category without the products it leaves: a food of its own, as another part may use all of it.
    const food_id = newId(FoodId);
    const holdings = view.holdings.filter((holding) => !leaves.has(holding.product_id));
    const amount = Grams.parse(holdings.reduce((sum, holding) => sum + holding.amount, 0));
    views = new Map([...views, [food_id, { ...view, food_id, holdings, amount }]]);
    return { food_id, amount: choice.amount, optional: false };
  });
  return checkBatch(lines, dishes, views).missing.length === 0;
}

/** Two picks of one part that could still draw on the same product, or null. */
function sharedProduct(picks: readonly Taken[], stock: Stock): { product: FoodId; users: Taken[] } | null {
  const users = new Map<string, Taken[]>();
  for (const pick of picks) {
    for (const product of productsOf(stock, pick.choice.food)) {
      if (!pick.leaves.has(product)) {
        const key = `${pick.part} ${product}`;
        const among = [...(users.get(key) ?? []), pick];
        if (among.length > 1) {
          return { product, users: picks.filter((other) => other.part === pick.part && !other.leaves.has(product) && productsOf(stock, other.choice.food).includes(product)) };
        }
        users.set(key, among);
      }
    }
  }
  return null;
}

/**
 * The parts that can't be filled, in the template's order: when parts compete, the later one falls short.
 * Null when that takes more than `tries` sets to work out.
 */
export function unfilledParts(parts: readonly PartToFill[], dishes: ReadonlyMap<FoodId, Dish>, stock: Stock, tries: number = MAX_TRIES): RecipeTemplatePartId[] | null {
  const budget = { left: tries, spent: false };

  /** Whether stock covers these picks at once, with no product serving two picks of the same part. */
  const fits = (picks: readonly Taken[]): boolean => {
    if (budget.left === 0) {
      budget.spent = true;
      return false;
    }
    budget.left -= 1;
    if (!covers(picks, dishes, stock)) {
      return false;
    }
    const shared = sharedProduct(picks, stock);
    if (shared === null) {
      return true;
    }
    // A product picked itself has nothing else to draw on, so a category leaves it. Between categories, try each.
    const { product, users } = shared;
    const itself = users.filter((pick) => pick.choice.food === product);
    return (itself.length > 0 ? itself : users).some((owner) =>
      fits(picks.map((pick) => (pick !== owner && users.includes(pick) ? { ...pick, leaves: new Set([...pick.leaves, product]) } : pick))),
    );
  };

  const canFill = (wanted: readonly OpenPart[]): boolean => {
    const place = (index: number, from: number, taken: number, picks: readonly Taken[]): boolean => {
      const part = wanted[index];
      if (part === undefined) {
        return true;
      }
      if (taken === part.picks) {
        return place(index + 1, 0, 0, picks);
      }
      // Stop where too few choices would remain for the part.
      return part.choices.slice(from, part.choices.length - (part.picks - taken) + 1).some((choice, offset) => {
        const next = [...picks, { part: part.id, choice, leaves: new Set<FoodId>() }];
        return fits(next) && place(index, from + offset + 1, taken + 1, next);
      });
    };
    return place(0, 0, 0, []);
  };

  const missing = new Set<RecipeTemplatePartId>();
  let open: OpenPart[] = [];
  for (const { id, picks, choices } of parts) {
    const alone = choices.filter((choice) => covers([{ part: id, choice, leaves: new Set() }], dishes, stock));
    if (alone.length < picks) {
      missing.add(id);
    } else {
      open.push({ id, picks, choices: alone });
    }
  }

  // A choice that draws on nothing any other choice could use is simply taken. A part filled that way competes
  // no more, which can free choices of other parts, so this repeats until nothing changes.
  const reach = new Map(open.flatMap((part) => part.choices.map((choice) => [choice.food, reachOf(choice.food, dishes, stock)])));
  const reachable = (choice: Choice): ReadonlySet<FoodId> => reach.get(choice.food) ?? new Set();
  for (let changed = true; changed; ) {
    const users = new Map<FoodId, number>();
    for (const product of open.flatMap((part) => part.choices.flatMap((choice) => [...reachable(choice)]))) {
      users.set(product, (users.get(product) ?? 0) + 1);
    }
    const isFree = (choice: Choice): boolean => [...reachable(choice)].every((product) => users.get(product) === 1);
    const before = open.length;
    open = open
      .map((part) => {
        const contested = part.choices.filter((choice) => !isFree(choice));
        return { ...part, picks: part.picks - (part.choices.length - contested.length), choices: contested };
      })
      .filter((part) => part.picks > 0);
    changed = open.length < before;
  }

  // The parts that could draw on the same stock, directly or through others, are filled together.
  const groups: { products: Set<FoodId>; parts: OpenPart[] }[] = [];
  for (const part of open) {
    const products = new Set(part.choices.flatMap((choice) => [...reachable(choice)]));
    const joined = groups.filter((group) => [...products].some((product) => group.products.has(product)));
    const merged = { products: new Set([...products, ...joined.flatMap((group) => [...group.products])]), parts: [...joined.flatMap((group) => group.parts), part] };
    groups.splice(0, groups.length, ...groups.filter((group) => !joined.includes(group)), merged);
  }
  const place = new Map(parts.map((part, index) => [part.id, index]));
  for (const group of groups) {
    const filled: OpenPart[] = [];
    for (const part of group.parts.toSorted((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))) {
      if (canFill([...filled, part])) {
        filled.push(part);
      } else {
        missing.add(part.id);
      }
    }
  }
  return budget.spent ? null : parts.filter((part) => missing.has(part.id)).map((part) => part.id);
}
