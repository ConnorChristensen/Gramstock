// The part of stock recipes calls (`StockForRecipes`), kept in memory: how much there is of each product (one
// package of it), its shelf-life settings, and what is never stocked. A category's stock is what the fake catalog
// puts inside it. The dry run takes from each product in turn; the real draw order is stock's, and the host's
// tests run recipes on the real stock.
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { StockError } from "@gramstock/stock-contract/errors";
import type { AvailableManyInput, AvailableView, PastDate, PlannedFood, ShelfLifeView } from "@gramstock/stock-contract/inputs";
import type { DateType, PackageRecord } from "@gramstock/stock-contract/records";
import { Grams } from "@gramstock/shared/amounts/gram";
import { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { CookId, FoodId, newId, PackageId, ShelfLifeId } from "@gramstock/shared/ids";
import { hasPermission } from "@gramstock/shared/request-context";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { FakeCatalog } from "./fake-catalog.ts";

const AT = Timestamp.parse("2026-02-01T09:00:00.000Z");

export interface Shelf {
  date_type?: DateType | null;
  sealed_days?: number;
  frozen_days?: number;
  usually_frozen?: boolean;
}

function counts(held: { readonly id: PackageId; readonly past: PastDate | null }, dates: AvailableManyInput["dates"], without: readonly string[]): boolean {
  return !without.includes(held.id) && (dates === "in_date" ? held.past === null : dates === "not_expired" ? held.past !== "expired" : true);
}

export class FakeStock implements StockForRecipes {
  private readonly held = new Map<FoodId, { id: PackageId; amount: number; frozen: number; past: PastDate | null }>();
  private readonly dates = new Map<FoodId, LocalDate>();
  private readonly untracked = new Set<FoodId>();
  private readonly shelves = new Map<FoodId, Shelf>();
  /** The dishes given the leftovers shelf life, once per call. */
  readonly leftovers: FoodId[] = [];
  /** Why each of these cooks can't be undone. */
  readonly blocked = new Map<CookId, StockError>();
  /** How often stock was asked, to see that a list is one call. */
  asked = 0;

  constructor(private readonly catalog: FakeCatalog) {}

  /** Sets what is in stock of a product, in g or ml, as one package, past its date if said. */
  put(product: FoodId, amount: number, frozen = 0, past: PastDate | null = null): PackageId {
    const id = this.held.get(product)?.id ?? newId(PackageId);
    this.held.set(product, { id, amount: amount * 1000, frozen: frozen * 1000, past });
    return id;
  }

  shelf(food: FoodId, settings: Shelf): void {
    this.shelves.set(food, settings);
  }

  neverStocked(food: FoodId): void {
    this.untracked.add(food);
  }

  private require(context: RequestContext): void {
    if (!hasPermission(context, "stock:read")) {
      throw new StockFailure({ code: "permission_denied", permission: "stock:read" });
    }
  }

  private async productsOf(context: RequestContext, food: FoodId): Promise<FoodId[]> {
    const kind = this.catalog.foods.get(food)?.kind;
    return kind === "category" ? (await this.catalog.descendants(context, { id: food })).map((view) => view.food.id) : [food];
  }

  availableMany: StockForRecipes["availableMany"] = async (context, { food_ids, dates = "any", without = [] }) => {
    this.require(context);
    this.asked += 1;
    const views: AvailableView[] = [];
    for (const id of food_ids.map((food) => FoodId.parse(food))) {
      if (this.untracked.has(id)) {
        views.push({ status: "not_stocked", food_id: id });
        continue;
      }
      const holdings = (await this.productsOf(context, id)).flatMap((product) => {
        const held = this.held.get(product);
        return held === undefined || held.amount === 0 || !counts(held, dates, without) ? [] : [{ product_id: product, amount: Grams.parse(held.amount), frozen: Grams.parse(held.frozen), own_amount: Grams.parse(held.amount) }];
      });
      const amount = Grams.parse(holdings.reduce((sum, holding) => sum + holding.amount, 0));
      views.push({ status: "stocked", food_id: id, measure: "g", amount, packages: holdings.length, probably_empty: 0, left_out: [], holdings });
    }
    return views;
  };

  /** Gives a product's package a date, which decides whether it has passed by a day to come. */
  dated(product: FoodId, date: string): void {
    this.dates.set(product, LocalDate.parse(date));
  }

  availableOn: StockForRecipes["availableOn"] = async (context, { food_ids, on }) => {
    const foods = await this.availableMany(context, { food_ids });
    const products = new Set(foods.flatMap((view) => (view.status === "stocked" ? view.holdings.map((holding) => holding.product_id) : [])));
    const lots = [...products].flatMap((product_id) => {
      const held = this.held.get(product_id);
      const date = this.dates.get(product_id) ?? null;
      return held === undefined ? [] : [{ product_id, amount: Grams.parse(held.amount), date, date_origin: "printed" as const, frozen: held.frozen > 0, past_today: held.past, past: held.past ?? (date !== null && date < LocalDate.parse(on) ? ("overdue" as const) : null) }];
    });
    return { foods, lots };
  };

  planDeductions: StockForRecipes["planDeductions"] = async (context, { lines, without = [] }) => {
    this.require(context);
    const left = new Map([...this.held].filter(([, held]) => counts(held, "any", without)).map(([product, held]) => [product, held.amount]));
    const foods = [...new Set(lines.map((line) => FoodId.parse(line.food_id)))];
    const taken = new Map<FoodId, Map<FoodId, number>>(foods.map((food) => [food, new Map()]));
    const short = new Map<FoodId, number>();
    const required = new Set<string>();
    for (const optional of [false, true]) {
      for (const food of foods) {
        let wanted = lines.filter((line) => line.food_id === food && (line.optional ?? false) === optional).reduce((sum, line) => sum + Math.round(line.amount * 1000), 0);
        for (const product of (await this.productsOf(context, food)).toSorted((a, b) => Number(this.isPast(a)) - Number(this.isPast(b)))) {
          const take = Math.min(wanted, left.get(product) ?? 0);
          if (take === 0) {
            continue;
          }
          wanted -= take;
          if (!optional) {
            required.add(`${food} ${product}`);
          }
          left.set(product, (left.get(product) ?? 0) - take);
          const from = taken.get(food);
          from?.set(product, (from.get(product) ?? 0) + take);
        }
        if (!optional) {
          short.set(food, wanted);
        }
      }
    }
    return {
      foods: foods.map((food): PlannedFood => {
        if (this.untracked.has(food)) {
          return { status: "not_stocked", food_id: food };
        }
        const needed = lines.filter((line) => line.food_id === food).reduce((sum, line) => sum + Math.round(line.amount * 1000), 0);
        const deductions = [...(taken.get(food) ?? [])].map(([product, amount]) => ({ package: this.packageOf(product), amount: Grams.parse(amount), past: this.held.get(product)?.past ?? null, optional: !required.has(`${food} ${product}`) }));
        return { status: "stocked", food_id: food, measure: "g", needed: Grams.parse(needed), short: Grams.parse(short.get(food) ?? 0), left_out: [], deductions };
      }),
    };
  };

  private isPast(product: FoodId): boolean {
    return (this.held.get(product)?.past ?? null) !== null;
  }

  private packageOf(product: FoodId): PackageRecord {
    const held = this.held.get(product);
    if (held === undefined) {
      throw new StockFailure({ code: "food_not_found", food_id: product });
    }
    const amount = Grams.parse(held.amount);
    return { id: held.id, product_id: product, size: amount, remaining: amount, opened_at: null, frozen: false, frozen_at: null, thawed_at: null, date: LocalDate.parse("2026-04-01"), date_origin: "printed", added_via: "manual", cook_id: null, removed_at: null, removed_as: null, created_at: AT, updated_at: AT };
  }

  effectiveShelfLife: StockForRecipes["effectiveShelfLife"] = (context, { food_id }) => {
    this.require(context);
    const id = FoodId.parse(food_id);
    const settings = this.shelves.get(id) ?? {};
    const days = (value: number | undefined) => value ?? null;
    const row = {
      id: newId(ShelfLifeId), name: "Test shelf life", only_for: null, date_type: settings.date_type ?? "best_before",
      sealed_days: days(settings.sealed_days), opened_days: null, frozen_days: days(settings.frozen_days), thawed_days: null,
      sealed_unit: settings.sealed_days === undefined ? null : ("day" as const), opened_unit: null, frozen_unit: settings.frozen_days === undefined ? null : ("day" as const), thawed_unit: null,
      usually_frozen: settings.usually_frozen ?? false, created_at: AT, updated_at: AT,
    };
    return Promise.resolve<ShelfLifeView>({ food_id: id, pick: "shelf_life", shelf_life: row, date_type: row.date_type, updated_at: AT });
  };

  setLeftoversShelfLife: StockForRecipes["setLeftoversShelfLife"] = (context, { food_id }) => {
    this.require(context);
    this.leftovers.push(FoodId.parse(food_id));
    return Promise.resolve();
  };

  householdSettings: StockForRecipes["householdSettings"] = (context) => {
    this.require(context);
    return Promise.resolve({ reminder_time: null, printed_date_order: "dmy", updated_at: null });
  };

  checkUndoCook: StockForRecipes["checkUndoCook"] = (context, { cook_id }) => {
    this.require(context);
    return Promise.resolve(this.blocked.get(CookId.parse(cook_id)) ?? null);
  };
}
