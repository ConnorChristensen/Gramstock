// Working out which shelf-life settings apply to a food (C1, C2, B6, C8). Each of the six settings is
// resolved on its own with the shared inheritance rule (ERD section 7): the food's own value, else the
// nearest category's, else the household's pick between categories that disagree. A setting in conflict
// has no value until someone picks (B6), so it is treated like one that was never set.
import type { FoodShelfLifeRecord } from "@gramstock/stock-contract/records";
import type { DateType } from "@gramstock/stock-contract/records";
import type { ShelfLifeView } from "@gramstock/stock-contract/inputs";
import type { StockTransaction } from "@gramstock/stock-contract/storage";
import type { FoodId, HouseholdId } from "@gramstock/shared/ids";
import { resolveInherited } from "@gramstock/shared/inheritance";
import type { Resolved } from "@gramstock/shared/inheritance";
import type { FoodTree } from "./catalog-access.ts";

/** The six settings of a food after inheritance. */
export interface ResolvedShelfLife {
  readonly date_type: Resolved<DateType>;
  readonly sealed_days: Resolved<number>;
  readonly opened_days: Resolved<number>;
  readonly frozen_days: Resolved<number>;
  readonly thawed_days: Resolved<number>;
  readonly usually_frozen: Resolved<boolean>;
}

/** Reads the rows of the food and of every category above it, and resolves each setting. */
export async function resolveShelfLife(tx: StockTransaction, household: HouseholdId, tree: FoodTree): Promise<ResolvedShelfLife> {
  const foods: FoodId[] = [tree.food, ...tree.ancestors.map((ancestor) => ancestor.category)];
  const rows = await tx.listFoodShelfLives(household, foods);

  function resolve<Value>(read: (row: FoodShelfLifeRecord) => Value | null): Resolved<Value> {
    const values = new Map<FoodId, Value>();
    for (const row of rows) {
      const value = read(row);
      if (value !== null) {
        values.set(row.food_id, value);
      }
    }
    return resolveInherited({ food: tree.food, ancestors: tree.ancestors, values, choice: tree.choice });
  }

  return {
    date_type: resolve((row) => row.date_type),
    sealed_days: resolve((row) => row.sealed_days),
    opened_days: resolve((row) => row.opened_days),
    frozen_days: resolve((row) => row.frozen_days),
    thawed_days: resolve((row) => row.thawed_days),
    usually_frozen: resolve((row) => row.usually_frozen),
  };
}

/** The value a setting has, or null if it is unset or in conflict. */
export function valueOf<Value>(resolved: Resolved<Value>): Value | null {
  switch (resolved.kind) {
    case "own":
    case "inherited":
    case "chosen":
      return resolved.value;
    case "conflict":
    case "unset":
      return null;
  }
}

/** One setting as the contract's view of it (the shared rule's camelCase becomes the contract's snake_case). */
function describe<Value>(resolved: Resolved<Value>) {
  switch (resolved.kind) {
    case "own":
      return { kind: "own" as const, value: resolved.value };
    case "inherited":
      return { kind: "inherited" as const, value: resolved.value, from: resolved.from, distance: resolved.distance };
    case "chosen":
      return { kind: "chosen" as const, value: resolved.value, from: resolved.from, distance: resolved.distance };
    case "conflict":
      return {
        kind: "conflict" as const,
        distance: resolved.distance,
        candidates: resolved.candidates.map((candidate) => ({ category: candidate.category, value: candidate.value })),
        stale_choice: resolved.staleChoice,
      };
    case "unset":
      return { kind: "unset" as const };
  }
}

export function viewOfShelfLife(food: FoodId, resolved: ResolvedShelfLife): ShelfLifeView {
  return {
    food_id: food,
    date_type: describe(resolved.date_type),
    sealed_days: describe(resolved.sealed_days),
    opened_days: describe(resolved.opened_days),
    frozen_days: describe(resolved.frozen_days),
    thawed_days: describe(resolved.thawed_days),
    usually_frozen: describe(resolved.usually_frozen),
  };
}
