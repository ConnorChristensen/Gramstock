// F14: filling the parts of a template for one meal, from what is in the house on its day once the meals before
// it have taken their share. A pure calculation, on the search "cookable now" uses for a template, so the two agree.
//
// A food fills a place when what is left of it covers everyone who eats. The foods of a part are tried in this
// order: covered by packages in date, then with frozen ones, then only with those past their date (D7a); within
// each, the soonest date first, then the order given. Every part is filled to its minimum before any part gets
// more, so an extra never takes what another needs.
import type { AvailableView, Lot, StockOn } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { compareDates } from "@gramstock/shared/dates";
import type { LocalDate } from "@gramstock/shared/dates";
import type { FoodId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { checkBatch } from "./cookable.ts";
import type { Dish } from "./cookable.ts";
import { createSearch, groupsOf } from "./cookable-template.ts";
import type { Choice, PartToFill } from "./cookable-template.ts";

/** `picks` is the minimum: the places a bowl can't do without. */
export interface BowlPart extends PartToFill {
  /** Null: no maximum, so as many as it allows. */
  readonly max: number | null;
}

/** What a choice has to rely on to cover everyone: frozen packages, or ones past their date. */
export type Reliance = "fresh" | "frozen" | "past_date";

export interface ChoiceView {
  readonly food: FoodId;
  /** What everyone together needs of it, in whole thousandths. */
  readonly need: Grams;
  /** What there is of the food itself, or null for one that is never stocked (B9a). */
  readonly left: Grams | null;
  /** Null when there isn't enough for everyone, even if a dish is made from its ingredients. */
  readonly relies_on: Reliance | null;
  /** The first date among the packages it would take. */
  readonly date: LocalDate | null;
  /** C11: whether that date was worked out; null without a date. */
  readonly date_origin: Lot["date_origin"] | null;
  /** What there isn't enough of: the food itself, or what its recipe lacks. */
  readonly missing: readonly FoodId[];
}

export interface FilledPart {
  readonly id: RecipeTemplatePartId;
  /** What fills its places: from the minimum to the maximum, and fewer only when it allows fewer foods. */
  readonly picks: readonly FoodId[];
  /** Everything it may use, best first. */
  readonly choices: readonly ChoiceView[];
}

export type Stock = ReadonlyMap<FoodId, AvailableView>;

const RELIANCES = ["fresh", "frozen", "past_date"] as const;

function relianceOf(lot: Lot): Reliance {
  return lot.past !== null ? "past_date" : lot.frozen ? "frozen" : "fresh";
}

/** The packages that remain once this much of each product is used. Cooking takes them in order, so the first go first. */
export function lotsLeft(lots: readonly Lot[], taken: ReadonlyMap<FoodId, number>): Lot[] {
  const used = new Map(taken);
  return lots.flatMap((lot) => {
    const gone = Math.min(lot.amount, used.get(lot.product_id) ?? 0);
    used.set(lot.product_id, (used.get(lot.product_id) ?? 0) - gone);
    return gone === lot.amount ? [] : [{ ...lot, amount: Grams.parse(lot.amount - gone) }];
  });
}

/** How much of a food one unit of each of its products is (B8). A lot's amount is in its product's own unit. */
export function ratesOf(view: AvailableView | undefined): ReadonlyMap<FoodId, number> {
  const holdings = view?.status === "stocked" ? view.holdings : [];
  return new Map(holdings.map((holding) => [holding.product_id, holding.own_amount === 0 ? 1 : holding.amount / holding.own_amount]));
}

/** What these packages hold between them, in the food's unit. */
export function sumOf(lots: readonly Lot[], rates: ReadonlyMap<FoodId, number>): number {
  return Math.round(lots.reduce((sum, lot) => sum + lot.amount * (rates.get(lot.product_id) ?? 1), 0));
}

/** Each food's stock, made of these packages only. */
export function stockOf(foods: StockOn["foods"], lots: readonly Lot[]): Map<FoodId, AvailableView> {
  const held = new Map<FoodId, { amount: number; frozen: number }>();
  for (const lot of lots) {
    const sum = held.get(lot.product_id) ?? { amount: 0, frozen: 0 };
    held.set(lot.product_id, { amount: sum.amount + lot.amount, frozen: sum.frozen + (lot.frozen ? lot.amount : 0) });
  }
  return new Map(
    foods.map((view): [FoodId, AvailableView] => {
      if (view.status === "not_stocked") {
        return [view.food_id, view];
      }
      const rates = ratesOf(view);
      const holdings = view.holdings.flatMap(({ product_id }) => {
        const sum = held.get(product_id);
        const rate = rates.get(product_id) ?? 1;
        return sum === undefined ? [] : [{ product_id, amount: Grams.parse(Math.round(sum.amount * rate)), frozen: Grams.parse(Math.round(sum.frozen * rate)), own_amount: Grams.parse(sum.amount) }];
      });
      return [view.food_id, { ...view, holdings, amount: Grams.parse(holdings.reduce((sum, holding) => sum + holding.amount, 0)) }];
    }),
  );
}

/** The first date among these packages, and whether it was worked out (C11): not if one with that date has it printed. */
export function earliestOf(lots: readonly Lot[]): Pick<ChoiceView, "date" | "date_origin"> {
  const date = lots.flatMap((lot) => (lot.date === null ? [] : [lot.date])).toSorted(compareDates)[0] ?? null;
  return { date, date_origin: date === null ? null : lots.some((lot) => lot.date === date && lot.date_origin === "printed") ? "printed" : "default" };
}

/** The packages of these products (with their `ratesOf`) that this much would come out of: what is past its date is taken last (D7a). */
export function lotsFor(products: ReadonlyMap<FoodId, number>, amount: number, lots: readonly Lot[]): Lot[] {
  let taken = 0;
  return [...lots.filter((lot) => lot.past === null), ...lots.filter((lot) => lot.past !== null)].filter((lot) => {
    const takes = products.has(lot.product_id) && taken < amount;
    taken += takes ? lot.amount * (products.get(lot.product_id) ?? 1) : 0;
    return takes;
  });
}

/** What there is of a choice, and what it has to rely on to cover everyone. */
function viewChoice(choice: Choice, dishes: ReadonlyMap<FoodId, Dish>, stocks: Readonly<Record<Reliance, Stock>>, lots: readonly Lot[]): ChoiceView {
  const missingFrom = (stock: Stock): readonly FoodId[] => checkBatch([{ food_id: choice.food, amount: choice.amount, optional: false }], dishes, stock).missing;
  const relies_on = RELIANCES.find((reliance) => missingFrom(stocks[reliance]).length === 0) ?? null;
  const missing = relies_on === null ? missingFrom(stocks.past_date) : [];
  const view = stocks.past_date.get(choice.food);
  if (view?.status !== "stocked") {
    return { food: choice.food, need: choice.amount, left: view === undefined ? Grams.parse(0) : null, relies_on, date: null, date_origin: null, missing };
  }
  const earliest = earliestOf(lotsFor(ratesOf(view), choice.amount, lots));
  return { food: choice.food, need: choice.amount, left: Grams.parse(view.amount), relies_on, ...earliest, missing };
}

function compare(a: ChoiceView, b: ChoiceView): number {
  const rank = (view: ChoiceView): number => (view.relies_on === null ? RELIANCES.length : RELIANCES.indexOf(view.relies_on));
  if (rank(a) !== rank(b)) {
    return rank(a) - rank(b);
  }
  if (a.relies_on === null) {
    // Not enough of either: the one that gets furthest.
    return (b.left ?? 0) / b.need - (a.left ?? 0) / a.need;
  }
  return a.date === b.date ? 0 : a.date === null ? 1 : b.date === null ? -1 : compareDates(a.date, b.date);
}

/** Each part's choices, best first. */
export function viewChoices(parts: readonly PartToFill[], dishes: ReadonlyMap<FoodId, Dish>, foods: StockOn["foods"], lots: readonly Lot[]): Map<RecipeTemplatePartId, ChoiceView[]> {
  const stocks = {
    fresh: stockOf(foods, lots.filter((lot) => relianceOf(lot) === "fresh")),
    frozen: stockOf(foods, lots.filter((lot) => relianceOf(lot) !== "past_date")),
    past_date: stockOf(foods, lots),
  };
  return new Map(parts.map((part) => [part.id, part.choices.map((choice) => viewChoice(choice, dishes, stocks, lots)).toSorted(compare)]));
}

/**
 * The bowl, its parts in the order given. A part always gets its minimum, foods there isn't enough of if need be;
 * beyond it, up to its maximum, only those that cover everyone.
 */
export function fillBowl(parts: readonly BowlPart[], dishes: ReadonlyMap<FoodId, Dish>, foods: StockOn["foods"], lots: readonly Lot[], tries?: number): FilledPart[] {
  const views = viewChoices(parts, dishes, foods, lots);
  const stock = stockOf(foods, lots);
  const viewsOf = (id: RecipeTemplatePartId): readonly ChoiceView[] => views.get(id) ?? [];

  const covered = parts.map((part): BowlPart => ({ ...part, choices: viewsOf(part.id).flatMap((view) => (view.relies_on === null ? [] : [{ food: view.food, amount: view.need }])) }));
  const limits = new Map(parts.map((part) => [part.id, part]));
  const picks = new Map<RecipeTemplatePartId, readonly FoodId[]>();
  for (const group of groupsOf(covered, dishes, stock)) {
    const search = createSearch(dishes, stock, tries);
    const places = new Map<RecipeTemplatePartId, number>();
    let best: ReadonlyMap<RecipeTemplatePartId, readonly Choice[]> = new Map();
    // Minimums first, then what each may have beyond its own.
    for (const limit of ["picks", "max"] as const) {
      for (const part of group) {
        const has = places.get(part.id) ?? 0;
        // As many of its places as can be filled together with what the others have so far.
        for (let count = Math.min(limits.get(part.id)?.[limit] ?? part.choices.length, part.choices.length); count > has; count -= 1) {
          const wanted = group.flatMap((other) => {
            const picks = other.id === part.id ? count : (places.get(other.id) ?? 0);
            return picks === 0 ? [] : [{ ...other, picks }];
          });
          const found = search.place(wanted);
          if (found !== null) {
            places.set(part.id, count);
            best = found;
            break;
          }
        }
      }
    }
    for (const [id, choices] of best) {
      picks.set(id, choices.map((choice) => choice.food));
    }
  }
  return parts.map((part) => {
    const taken = picks.get(part.id) ?? [];
    const rest = viewsOf(part.id).map((view) => view.food).filter((food) => !taken.includes(food)).slice(0, Math.max(0, part.picks - taken.length));
    return { id: part.id, picks: [...taken, ...rest], choices: viewsOf(part.id) };
  });
}
