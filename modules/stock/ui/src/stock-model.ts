// What the stock table shows (D13), worked out from the APIs' answers: each product in stock with its packages, the categories
// it counts under at the level chosen, and the amount, next date and worst status of each row. Pure functions, so they are tested
// without a screen.
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";

/** One package as the stock API sends it. */
export interface PackageRow {
  readonly id: PackageId;
  readonly product_id: FoodId;
  readonly size: number;
  readonly remaining: number;
  readonly opened_at: string | null;
  readonly frozen: boolean;
  readonly date: string | null;
  readonly date_origin: "default" | "printed";
}

export type Status = "expired" | "overdue" | "expiring_soon";

export interface Product {
  readonly name: string;
  readonly measure: Measure;
  readonly brand: string | null;
  /** The package size; null for a loose product. */
  readonly size: number | null;
  /** B8: the g per ml that applies to it, its own or a category's. */
  readonly density?: number | null | undefined;
}

/** A product that has packages, and the categories it is directly in. */
export interface Item {
  readonly id: FoodId;
  readonly product: Product;
  /** In the order deductions draw from them. */
  readonly packages: readonly PackageRow[];
  readonly categories: readonly FoodId[];
}

/** The household's categories (archived ones left out) and which of them each one is directly in. */
export interface Tree {
  readonly names: ReadonlyMap<FoodId, string>;
  readonly parents: ReadonlyMap<FoodId, readonly FoodId[]>;
  /** What each category's total is shown in (B8). */
  readonly measures?: ReadonlyMap<FoodId, Measure>;
}

/** What is said about a set of packages: a product's, or all those of a category's products. */
export interface Facts {
  /** The sums of what is left, one per unit in use, the larger first. Empty when every package is probably empty. */
  readonly amounts: readonly { readonly measure: Measure; readonly amount: number }[];
  /** How many packages are not probably empty. */
  readonly counted: number;
  readonly packages: number;
  readonly opened: number;
  readonly frozen: boolean;
  /** The earliest date among the packages that are not probably empty. */
  readonly nextDate: string | null;
  /** C11: whether that date was worked out. False if any package with it has it printed. */
  readonly nextDateEstimated: boolean;
  /** The worst status among them, and how many packages have it. */
  readonly status: Status | null;
  readonly statusCount: number;
}

export interface Row {
  readonly key: string;
  /** Null for a row of one product. */
  readonly categoryId: FoodId | null;
  /** A category's name, or the product's. */
  readonly name: string;
  readonly items: readonly Item[];
  readonly facts: Facts;
  /** True for a category row that does not hold everything in stock inside its category, which its name then says. */
  readonly partial: boolean;
}

const SEVERITY: Record<Status, number> = { expiring_soon: 1, overdue: 2, expired: 3 };

/** Sums amounts of up to three decimals without floating-point crumbs. */
export function sum(values: readonly number[]): number {
  return Math.round(values.reduce((total, value) => total + value * 1000, 0)) / 1000;
}

/** `into` is a category's measure: a product measured the other way is converted to it by its density, and without one keeps its own unit. */
export function factsOf(items: readonly Item[], statuses: ReadonlyMap<PackageId, Status | null>, into?: Measure): Facts {
  const all = items.flatMap((item) => {
    const { measure, density } = item.product;
    const converted = into !== undefined && into !== measure && density != null;
    const rate = converted ? (measure === "ml" ? density : 1 / density) : 1;
    return item.packages.map((pack) => ({ pack, measure: converted ? into : measure, amount: pack.remaining * rate }));
  });
  const counted = all.filter(({ pack }) => pack.remaining > 0);
  const amounts = (["g", "ml"] as const)
    .map((measure) => ({ measure, amount: sum(counted.filter((entry) => entry.measure === measure).map((entry) => entry.amount)) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  let status: Status | null = null;
  let statusCount = 0;
  for (const { pack } of counted) {
    const own = statuses.get(pack.id) ?? null;
    if (own === null) {
      continue;
    }
    if (status === null || SEVERITY[own] > SEVERITY[status]) {
      status = own;
      statusCount = 1;
    } else if (own === status) {
      statusCount += 1;
    }
  }
  const nextDate = counted.flatMap(({ pack }) => (pack.date === null ? [] : [pack.date])).sort()[0] ?? null;
  return {
    amounts,
    counted: counted.length,
    packages: all.length,
    opened: counted.filter(({ pack }) => pack.opened_at !== null).length,
    frozen: all.some(({ pack }) => pack.frozen),
    nextDate,
    nextDateEstimated: nextDate !== null && counted.every(({ pack }) => pack.date !== nextDate || pack.date_origin === "default"),
    status,
    statusCount,
  };
}

/** The products that have packages. A product the catalog did not answer for is left out. */
export function buildItems(packages: readonly PackageRow[], products: ReadonlyMap<FoodId, Product>, tree: Tree, memberships: readonly { category_id: FoodId; member_id: FoodId }[]): Item[] {
  const byProduct = new Map<FoodId, PackageRow[]>();
  for (const row of packages) {
    byProduct.set(row.product_id, [...(byProduct.get(row.product_id) ?? []), row]);
  }
  const direct = new Map<FoodId, FoodId[]>();
  for (const edge of memberships) {
    if (tree.names.has(edge.category_id)) {
      direct.set(edge.member_id, [...(direct.get(edge.member_id) ?? []), edge.category_id]);
    }
  }
  const items: Item[] = [];
  for (const [id, group] of byProduct) {
    const product = products.get(id);
    if (product !== undefined) {
      items.push({ id, product, packages: group, categories: direct.get(id) ?? [] });
    }
  }
  return items;
}

/** The categories a product counts under at a level of 1 or more: its own, each step up swapping a category for its parents. One with no parent stays. */
export function categoriesAt(item: Item, level: number, tree: Tree): readonly FoodId[] {
  let at: readonly FoodId[] = item.categories;
  for (let step = 1; step < level; step += 1) {
    at = [...new Set(at.flatMap((category) => tree.parents.get(category) ?? [category]))];
  }
  return at;
}

/** The highest level worth showing: the one at which every product is under its top categories. The graph has no loops, so this ends. */
export function topLevel(items: readonly Item[], tree: Tree): number {
  const atTop = (level: number) => items.every((item) => categoriesAt(item, level, tree).every((category) => (tree.parents.get(category) ?? []).length === 0));
  let level = 1;
  while (!atTop(level)) {
    level += 1;
  }
  return level;
}

/** Whether a category is the food's own or anywhere above one of them. */
export function isUnder(item: Item, category: FoodId, tree: Tree): boolean {
  const seen = new Set<FoodId>();
  const queue = [...item.categories];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    if (next === category) {
      return true;
    }
    if (!seen.has(next)) {
      seen.add(next);
      queue.push(...(tree.parents.get(next) ?? []));
    }
  }
  return false;
}

/** The rows at a level: 0 is a row per product; above it products are grouped by category, and one in no category stays its own row. */
export function buildRows(items: readonly Item[], level: number, tree: Tree, statuses: ReadonlyMap<PackageId, Status | null>): { rows: Row[]; countedTwice: boolean } {
  const groups = new Map<FoodId, Item[]>();
  const alone: Item[] = [];
  let countedTwice = false;
  for (const item of items) {
    const categories = level === 0 ? [] : categoriesAt(item, level, tree);
    if (categories.length === 0) {
      alone.push(item);
    }
    countedTwice ||= categories.length > 1;
    for (const category of categories) {
      groups.set(category, [...(groups.get(category) ?? []), item]);
    }
  }
  const rows: Row[] = alone.map((item) => ({ key: item.id, categoryId: null, name: item.product.name, items: [item], facts: factsOf([item], statuses), partial: false }));
  for (const [category, group] of groups) {
    const partial = items.filter((item) => isUnder(item, category, tree)).length > group.length;
    rows.push({ key: category, categoryId: category, name: tree.names.get(category) ?? "", items: group, facts: factsOf(group, statuses, tree.measures?.get(category)), partial });
  }
  return { rows, countedTwice };
}

export type SortBy = "name" | "brand" | "size" | "amount" | "date";

export interface Sort {
  readonly by: SortBy;
  readonly ascending: boolean;
}

/** Ties go by name. A row with no date is last when sorting by date, soonest first. */
export function sortRows(rows: readonly Row[], sort: Sort, locale: string): Row[] {
  const collator = new Intl.Collator(locale);
  const total = (row: Row) => sum(row.facts.amounts.map((entry) => entry.amount));
  const brand = (row: Row) => row.items[0]?.product.brand ?? "";
  const size = (row: Row) => row.items[0]?.product.size ?? 0;
  const compare: Record<SortBy, (a: Row, b: Row) => number> = {
    name: (a, b) => collator.compare(a.name, b.name),
    brand: (a, b) => collator.compare(brand(a), brand(b)),
    size: (a, b) => size(a) - size(b),
    amount: (a, b) => total(a) - total(b),
    date: (a, b) => (a.facts.nextDate ?? "9999-99-99").localeCompare(b.facts.nextDate ?? "9999-99-99"),
  };
  const direction = sort.ascending ? 1 : -1;
  return [...rows].sort((a, b) => direction * compare[sort.by](a, b) || collator.compare(a.name, b.name));
}

export type Filter = "all" | Status;

/** Whether a row passes the search box (its name, or a product's name or brand in it; case and accents ignored) and the status filter. */
export function passes(row: Row, search: string, filter: Filter): boolean {
  const wanted = foldText(search.trim());
  const texts = [row.name, ...row.items.flatMap((item) => [item.product.name, item.product.brand ?? ""])];
  return (wanted === "" || texts.some((text) => foldText(text).includes(wanted))) && (filter === "all" || row.facts.status === filter);
}

/** Worst first, then soonest: the order of a category's products in its details. */
export function worstFirst(rows: readonly Row[]): Row[] {
  const rank = (row: Row) => (row.facts.status === null ? 0 : SEVERITY[row.facts.status]);
  return [...rows].sort((a, b) => rank(b) - rank(a) || (a.facts.nextDate ?? "9999-99-99").localeCompare(b.facts.nextDate ?? "9999-99-99"));
}

/** Whole days from `today` to `date` (both `YYYY-MM-DD`): negative once the date has passed. */
export function daysBetween(today: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
