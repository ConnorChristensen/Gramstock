// Reads what a calculation needs through the ports, level by level: the foods, what is inside their categories, and the
// recipes of their dishes, each once. Then each food's figures are worked out from what was read; `calc/` gets plain data.
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import type { CatalogForNutrition, RecipesForNutrition, StockForNutrition } from "@gramstock/nutrition-contract/ports";
import type { FoodDefaults, FoodValue } from "@gramstock/nutrition-contract/inputs";
import type { FoodValueRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage, NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import type { NutrientValue, ValueRange } from "@gramstock/nutrition-contract/values";
import type { RecipeView } from "@gramstock/recipes-contract/inputs";
import { DEFAULT_DENSITY, DEFAULT_DENSITY_MARGIN, rateOf } from "@gramstock/shared/amounts/density";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import type { RequestContext } from "@gramstock/shared/request-context";
import { amountInMeasure } from "./amounts.ts";
import { boundsOf, weightPer100 } from "./calc/bounds.ts";
import { categoryFigures, categoryShare } from "./calc/category.ts";
import type { CategoryDefaults, CategoryFigures, CategoryProduct } from "./calc/category.ts";
import { couldAdd, eachNutrient } from "./calc/figures.ts";
import { openDefaults } from "./food-defaults.ts";
import { valueOf } from "./food-values.ts";
import { fruitAndVegetables } from "./group-reader.ts";
import { EXACT, mergeAccuracy, noValue, noValues, recipeFigures, spreadOf } from "./calc/recipe.ts";
import type { Figures } from "./calc/recipe.ts";

export interface TreeDependencies {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
  readonly stock: StockForNutrition | null;
  /** Null without the recipes module: a dish then has no figures. */
  readonly recipes: RecipesForNutrition | null;
}

/** A food's own values as stored: each per 100 of its own measure, or of `per_measure`. */
async function storedValues(tx: NutritionTransaction, food: FoodId): Promise<readonly FoodValueRecord[]> {
  return tx.listValues(food);
}

type Density = Awaited<ReturnType<CatalogForNutrition["densities"]>>[number] | undefined;

/** How a value per 100 of `measure` becomes one per 100 of `into`: by the density set (B8), else by the default's range (B8a). */
function conversion(into: Measure, measure: Measure, density: Density): { rate: ValueRange; assumed: boolean } {
  const exactly = (rate: number) => ({ min: rate, avg: rate, max: rate });
  if (measure === into) {
    return { rate: exactly(1), assumed: false };
  }
  if (density?.kind === "own" || density?.kind === "inherited") {
    return { rate: exactly(rateOf(into, measure, density.density)), assumed: false };
  }
  const middle = rateOf(into, measure, DEFAULT_DENSITY);
  const ends = [1 - DEFAULT_DENSITY_MARGIN, 1 + DEFAULT_DENSITY_MARGIN].map((share) => (into === "ml" ? share : 1 / share) * middle);
  return { rate: { min: Math.min(...ends), avg: middle, max: Math.max(...ends) }, assumed: true };
}

const times = (value: ValueRange, rate: ValueRange): ValueRange => ({ min: value.min * rate.min, avg: value.avg * rate.avg, max: value.max * rate.max });

/** B5b: a food's own values, and its categories' for the nutrients it has none of. */
function withDefaults(rows: readonly FoodValueRecord[], defaults: FoodDefaults | undefined): readonly FoodValue[] {
  const own = rows.map(valueOf);
  const known = new Set(own.map((value) => value.code));
  return [...own, ...(defaults?.values ?? []).filter((value) => !known.has(value.code))];
}

/** The values per 100 of the food's own measure; those stored per 100 of the other are converted. */
function converted(measure: Measure, all: readonly FoodValue[], density: Density): Pick<ProductNode, "values" | "printed" | "assumed"> {
  const values: Partial<Record<NutrientCode, ValueRange>> = {};
  const printed: Partial<Record<NutrientCode, number>> = {};
  let assumed = false;
  for (const row of all) {
    const value = toNumber(row.per_100);
    const exact = { min: value, avg: value, max: value };
    if (row.per_measure === null || row.per_measure === measure) {
      values[row.code] = exact;
      continue;
    }
    const into = conversion(measure, row.per_measure, density);
    values[row.code] = times(exact, into.rate);
    printed[row.code] = value;
    assumed ||= into.assumed;
  }
  return { values, printed, assumed };
}

/** A product's share of fruit and vegetables (I3): all of it, or none. */
function shareOf(inGroup: boolean): NutrientValue {
  const grams = inGroup ? 100 : 0;
  return { status: "known", range: { min: grams, avg: grams, max: grams } };
}

/** What 100 of a food weighs at most: by its own or inherited density, not the assumed one (E6). */
const weightOf = (measure: Measure, density: Density): number => weightPer100(measure, density?.kind === "own" || density?.kind === "inherited" ? density.density : undefined);

function ownFigures(food: FoodId, { values, assumed, weight }: ProductNode, inGroup: boolean): Figures {
  const bounds = boundsOf(weight, values);
  const lacking = NutrientCode.options.filter((code) => values[code] === undefined);
  return {
    values: eachNutrient((code) => {
      const range = values[code];
      return range === undefined ? noValue(food, bounds[code]) : { status: "known", range };
    }),
    accuracy: assumed ? { ...EXACT, assumed_density: [food] } : EXACT,
    spreads: new Map(),
    gaps: lacking.length === 0 ? new Map() : new Map([[food, eachNutrient((code) => (values[code] === undefined ? bounds[code] : 0))]]),
    group: shareOf(inGroup),
  };
}

/** A recipe's lines to calculate with. None while it can't be calculated: in a loop (E5), unconverted (E9a) or deleted. */
export function linesOf(view: RecipeView): { food_id: FoodId; amount: number }[] {
  if (view.loop !== null || view.recipe.unconverted || view.recipe.archived_at !== null) {
    return [];
  }
  return view.ingredients.flatMap((row) => (row.food_id === null || row.amount === null ? [] : [{ food_id: row.food_id, amount: amountInMeasure(row.amount) }]));
}

interface Member {
  readonly id: FoodId;
  readonly in_stock: boolean;
  /** The product's own measure, and the category's. */
  readonly measure: Measure;
  readonly into: Measure;
  readonly density: Density;
}

interface ProductNode {
  readonly kind: "product";
  readonly view: FoodView;
  readonly values: Partial<Readonly<Record<NutrientCode, ValueRange>>>;
  /** The values stored per 100 of the other measure, as stored. */
  readonly printed: Partial<Readonly<Record<NutrientCode, number>>>;
  /** Some value was converted by the default density (B8a). */
  readonly assumed: boolean;
  /** What 100 of it weighs at most. */
  readonly weight: number;
  /** It has no value of its own and uses its categories' (B5b). */
  readonly on_defaults: boolean;
}

interface CategoryNode {
  readonly kind: "category";
  readonly view: FoodView;
  readonly members: readonly Member[];
  readonly defaults: CategoryDefaults;
  readonly weight: number;
}

type Node =
  | ProductNode
  | { readonly kind: "dish"; readonly view: FoodView; readonly recipe: RecipeView | null }
  | CategoryNode;

export interface CategoryResult extends CategoryFigures {
  readonly members: readonly Member[];
  readonly on_defaults: readonly FoodId[];
  readonly all_on_its_defaults: boolean;
}

/** One request's reading. `load` before asking about a food. */
export function openTree(deps: TreeDependencies, context: RequestContext) {
  const { storage, catalog, stock, recipes } = deps;
  const nodes = new Map<FoodId, Node>();
  const computed = new Map<FoodId, Figures>();
  const categories = new Map<FoodId, CategoryResult>();
  let group: ReadonlySet<FoodId> = new Set();
  let groupRead = false;
  const defaults = openDefaults(deps, context);

  async function dishRecipe(food: FoodId): Promise<RecipeView | null> {
    const record = recipes === null ? null : await recipes.recipeOfFood(context, { food_id: food });
    return recipes === null || record === null ? null : recipes.getRecipe(context, { id: record.id });
  }

  /** Reads one level, and says which foods the next one asks for. */
  async function readLevel(ids: readonly FoodId[]): Promise<FoodId[]> {
    const asked = await catalog.getFoods(context, { ids: [...ids] });
    const views = new Map<FoodId, FoodView>(asked.map((view) => [view.food.id, view]));
    const inside = new Map<FoodId, FoodView[]>();
    for (const view of asked) {
      if (view.kind === "category") {
        const products = (await catalog.descendants(context, { id: view.food.id })).filter((member) => member.kind === "product" && member.food.archived_at === null);
        inside.set(view.food.id, products);
        for (const member of products) {
          views.set(member.food.id, member);
        }
      }
    }
    const fresh = [...views.values()].filter((view) => !nodes.has(view.food.id));
    if (!groupRead) {
      group = await fruitAndVegetables(catalog, context);
      groupRead = true;
    }
    const own = fresh.filter((view) => view.kind === "product" && !view.product.prepared);
    const rows = await storage.transaction(async (tx) => {
      const found = new Map<FoodId, readonly FoodValueRecord[]>();
      for (const { food } of [...own, ...asked.filter((view) => view.kind === "category" && view.food.archived_at === null)]) {
        found.set(food.id, await storedValues(tx, food.id));
      }
      return found;
    });
    // B5b: a food with a value for every nutrient needs no defaults; a category's own are filled in from above it in the same way.
    const lacking = [...own, ...asked.filter((view) => view.kind === "category")].filter(({ food }) => (rows.get(food.id) ?? []).length < NutrientCode.options.length);
    const given = await defaults.of(lacking.map(({ food }) => food));
    const all = new Map([...own, ...asked.filter((view) => view.kind === "category")].map(({ food }) => [food.id, withDefaults(rows.get(food.id) ?? [], given.get(food.id))]));
    // Values stored per 100 of the other measure, products measured the other way from a category, and what is in ml, as a
    // value it lacks is bounded by its weight, need a density.
    const converting = [...all].filter(([id, values]) => values.some((value) => value.per_measure !== null && value.per_measure !== views.get(id)?.food.measure)).map(([id]) => id);
    const mixed = [...inside].flatMap(([category, products]) => products.filter((member) => member.food.measure !== views.get(category)?.food.measure).map((member) => member.food.id));
    const liquid = [...all.keys()].filter((id) => views.get(id)?.food.measure === "ml");
    const needed = [...new Set([...converting, ...mixed, ...liquid])];
    const densities = new Map((needed.length === 0 ? [] : await catalog.densities(context, { ids: needed })).map((view) => [view.food_id, view]));
    for (const view of own) {
      nodes.set(view.food.id, {
        kind: "product",
        view,
        ...converted(view.food.measure, all.get(view.food.id) ?? [], densities.get(view.food.id)),
        weight: weightOf(view.food.measure, densities.get(view.food.id)),
        on_defaults: (rows.get(view.food.id) ?? []).length === 0 && (given.get(view.food.id)?.values.length ?? 0) > 0,
      });
    }

    const next = new Set<FoodId>();
    for (const view of fresh) {
      if (view.kind === "product" && view.product.prepared) {
        const recipe = await dishRecipe(view.food.id);
        nodes.set(view.food.id, { kind: "dish", view, recipe });
        for (const line of recipe === null ? [] : linesOf(recipe)) {
          next.add(line.food_id);
        }
      }
    }

    const members = [...new Set([...inside.values()].flatMap((products) => products.map((view) => view.food.id)))];
    const stocked = new Set(stock === null || members.length === 0 ? [] : await stock.inStockProducts(context, { among: members }));
    for (const view of asked) {
      const products = inside.get(view.food.id);
      if (products !== undefined) {
        nodes.set(view.food.id, {
          kind: "category",
          view,
          defaults: converted(view.food.measure, all.get(view.food.id) ?? [], densities.get(view.food.id)),
          weight: weightOf(view.food.measure, densities.get(view.food.id)),
          members: products.map(({ food }) => ({ id: food.id, in_stock: stocked.has(food.id), measure: food.measure, into: view.food.measure, density: densities.get(food.id) })),
        });
      }
    }
    return [...next].filter((id) => !nodes.has(id));
  }

  function categoryOf(id: FoodId, { members, defaults: own, weight }: CategoryNode, path: ReadonlySet<FoodId>): CategoryResult {
    const before = categories.get(id);
    if (before !== undefined) {
      return before;
    }
    const inner = new Set(path).add(id);
    const products = members.map((member): CategoryProduct => {
      const { values } = figuresOf(member.id, inner);
      const node = nodes.get(member.id);
      const printed = node?.kind === "product" && member.measure !== member.into ? node.printed : {};
      const across = conversion(member.into, member.measure, member.density);
      const known: Partial<Record<NutrientCode, ValueRange>> = {};
      // Its own converted values only count here when it shares the category's measure: else they are taken as stored.
      let assumed = member.measure === member.into && node?.kind === "product" && node.assumed;
      for (const code of NutrientCode.options) {
        const value = values[code];
        const asPrinted = printed[code];
        // Stored per 100 of the category's measure: taken as it is, not converted there and back.
        if (asPrinted !== undefined) {
          known[code] = { min: asPrinted, avg: asPrinted, max: asPrinted };
        } else if (value.status === "known") {
          // A dish with a value missing lacks it: its known part says nothing of where the range ends.
          known[code] = times(value.range, across.rate);
          assumed ||= across.assumed;
        }
      }
      return { id: member.id, in_stock: member.in_stock, values: known, assumed };
    });
    const using = members.flatMap((member) => {
      const node = nodes.get(member.id);
      return node?.kind === "product" && node.on_defaults ? [node] : [];
    });
    const result = {
      ...categoryFigures(id, products, own, weight),
      members,
      on_defaults: using.map((node) => node.view.food.id),
      // One that takes them from a nearer category, or from another one, has values of a different kind.
      all_on_its_defaults: members.length > 0 && using.length === members.length && using.every((node) => NutrientCode.options.every((code) => node.values[code]?.avg === own.values[code]?.avg)),
    };
    categories.set(id, result);
    return result;
  }

  function figuresOf(id: FoodId, path: ReadonlySet<FoodId> = new Set()): Figures {
    const before = computed.get(id);
    if (before !== undefined) {
      return before;
    }
    const node = nodes.get(id);
    // Recipes refuses a loop (E5); the path is a guard against one made while this was being read.
    if (node === undefined || path.has(id)) {
      return noValues(id, boundsOf(weightPer100("g")), weightPer100("g"));
    }
    let figures: Figures;
    if (node.kind === "product") {
      figures = ownFigures(id, node, group.has(id));
    } else if (node.kind === "category") {
      const result = categoryOf(id, node, path);
      const used = result.used.map((product) => figuresOf(product.food_id, new Set(path).add(id)).accuracy);
      const accuracy = mergeAccuracy([{ ...EXACT, generic: [id], assumed_density: [...result.assumed_density] }, ...used]);
      const inside = node.members.map((member) => ({ ...member, ...figuresOf(member.id, new Set(path).add(id)) }));
      // One inside Fruit or Vegetable holds nothing else; any other counts by its products, and has none with nothing inside.
      const share = group.has(id) ? shareOf(true) : (categoryShare(inside) ?? (inside.length === 0 ? shareOf(false) : noValue(id, node.weight)));
      const unvalued = NutrientCode.options.some((code) => result.values[code].status !== "known");
      const gaps = unvalued ? new Map([[id, eachNutrient((code) => couldAdd(result.values[code]))]]) : new Map();
      figures = { values: result.values, accuracy, spreads: new Map([[id, spreadOf(result.values)]]), gaps, group: share };
    } else {
      const lines = node.recipe === null ? [] : linesOf(node.recipe);
      const finished = node.recipe?.finished.weight_g ?? null;
      if (lines.length === 0 || finished === null || node.recipe === null) {
        // The dish of a recipe that can't be calculated is a food with no values (E6).
        const weight = weightPer100(node.view.food.measure);
        return noValues(id, boundsOf(weight), weight);
      }
      const inner = new Set(path).add(id);
      figures = recipeFigures(
        lines.map((line) => ({ amount: line.amount, figures: figuresOf(line.food_id, inner) })),
        toNumber(finished),
        node.recipe.finished.estimated,
      );
    }
    computed.set(id, figures);
    return figures;
  }

  return {
    async load(ids: readonly FoodId[]): Promise<void> {
      let pending = [...new Set(ids)].filter((id) => !nodes.has(id));
      while (pending.length > 0) {
        pending = await readLevel(pending);
      }
    },
    /** A food that was loaded, or undefined when the catalog doesn't know it. */
    view: (id: FoodId): FoodView | undefined => nodes.get(id)?.view,
    figures: (id: FoodId): Figures => figuresOf(id),
    /** A loaded category's range and what it was made of; null for any other food. */
    category: (id: FoodId): CategoryResult | null => {
      const node = nodes.get(id);
      return node?.kind === "category" ? categoryOf(id, node, new Set()) : null;
    },
  };
}
