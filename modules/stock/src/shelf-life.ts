// What a product picked (C2) and the values its dates are worked out from: a named shelf life, its own values, or nothing, in which
// case the date is asked for each time. Nothing is inherited, so the catalog isn't asked.
import type { ShelfLifeView } from "@gramstock/stock-contract/inputs";
import type { DateType, FoodShelfLifeRecord, ShelfLifeRecord } from "@gramstock/stock-contract/records";
import type { StockTransaction } from "@gramstock/stock-contract/storage";
import type { FoodId } from "@gramstock/shared/ids";

/** How one product keeps. */
export interface Keeping {
  readonly date_type: DateType;
  readonly usually_frozen: boolean;
  readonly sealed_days: number | null;
  readonly opened_days: number | null;
  readonly frozen_days: number | null;
  readonly thawed_days: number | null;
}

function keepingFrom(pick: FoodShelfLifeRecord | null, shelfLife: ShelfLifeRecord | null): Keeping {
  return shelfLife ?? { date_type: pick?.date_type ?? "best_before", usually_frozen: false, sealed_days: null, opened_days: null, frozen_days: null, thawed_days: null };
}

async function picked(tx: StockTransaction, food: FoodId): Promise<{ pick: FoodShelfLifeRecord | null; shelfLife: ShelfLifeRecord | null }> {
  const pick = await tx.getFoodShelfLife(food);
  const id = pick?.shelf_life_id ?? null;
  return { pick, shelfLife: id === null ? null : await tx.getShelfLife(id) };
}

export async function keepingOf(tx: StockTransaction, food: FoodId): Promise<Keeping> {
  const { pick, shelfLife } = await picked(tx, food);
  return keepingFrom(pick, shelfLife);
}

export async function viewOfShelfLife(tx: StockTransaction, food: FoodId): Promise<ShelfLifeView> {
  const { pick, shelfLife } = await picked(tx, food);
  return {
    food_id: food,
    pick: shelfLife === null ? "ask" : shelfLife.name === null ? "own" : "shelf_life",
    shelf_life: shelfLife,
    date_type: keepingFrom(pick, shelfLife).date_type,
    updated_at: pick?.updated_at ?? null,
  };
}
