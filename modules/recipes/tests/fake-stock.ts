// The part of stock recipes calls (`StockForRecipes`), kept in memory: how much there is of each product, and
// what is never stocked. A category's stock is what the fake catalog puts inside it. The host's tests run
// recipes on the real stock.
import type { StockForRecipes } from "@gramstock/recipes-contract/stock-port";
import { StockFailure } from "@gramstock/stock-contract/errors";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import { Grams } from "@gramstock/shared/amounts/gram";
import { FoodId } from "@gramstock/shared/ids";
import { hasPermission } from "@gramstock/shared/request-context";
import type { FakeCatalog } from "./fake-catalog.ts";

export class FakeStock implements StockForRecipes {
  private readonly held = new Map<FoodId, { amount: number; frozen: number }>();
  private readonly untracked = new Set<FoodId>();
  /** How often stock was asked, to see that a list is one call. */
  asked = 0;

  constructor(private readonly catalog: FakeCatalog) {}

  /** Sets what is in stock of a product, in g or ml. */
  put(product: FoodId, amount: number, frozen = 0): void {
    this.held.set(product, { amount: amount * 1000, frozen: frozen * 1000 });
  }

  neverStocked(food: FoodId): void {
    this.untracked.add(food);
  }

  availableMany: StockForRecipes["availableMany"] = async (context, { food_ids }) => {
    if (!hasPermission(context, "stock:read")) {
      throw new StockFailure({ code: "permission_denied", permission: "stock:read" });
    }
    this.asked += 1;
    const views: AvailableView[] = [];
    for (const id of food_ids.map((food) => FoodId.parse(food))) {
      if (this.untracked.has(id)) {
        views.push({ status: "not_stocked", food_id: id });
        continue;
      }
      const kind = this.catalog.foods.get(id)?.kind;
      const inside = kind === "category" ? (await this.catalog.descendants(context, { id })).map((view) => view.food.id) : [id];
      const holdings = inside.flatMap((product) => {
        const held = this.held.get(product);
        return held === undefined || held.amount === 0 ? [] : [{ product_id: product, amount: Grams.parse(held.amount), frozen: Grams.parse(held.frozen) }];
      });
      const amount = Grams.parse(holdings.reduce((sum, holding) => sum + holding.amount, 0));
      views.push({ status: "stocked", food_id: id, measure: "g", amount, packages: holdings.length, probably_empty: 0, left_out: [], holdings });
    }
    return views;
  };
}
