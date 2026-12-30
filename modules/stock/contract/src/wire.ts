// How stock's records cross the HTTP API. The module and its storage hold an amount as whole
// thousandths; the API carries it as a JSON number in g or ml with at most 3 decimals (ERD section 9).
// Each wire schema below is the record's own schema with its amount fields replaced, so a field renamed
// in `records.ts` breaks this file at build time. The `…ToWire` functions are the only place thousandths
// become numbers.
import { z } from "zod";
import { BelowMinimum, KeepStockedView } from "./inputs.ts";
import type { BelowMinimum as Below, KeepStockedView as KeepStocked } from "./inputs.ts";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { DeductionPlan, ExpiryItem, ExpiryList, Lot, NotStockedView, PlannedFood, RecentScan, RecentScans, StockedView, StockOn } from "./inputs.ts";
import type { AvailableView as Available, DeductionPlan as Plan, ExpiryList as Expiry, RecentScans as Recent, StockOn as StockThen } from "./inputs.ts";
import { MovementRecord, PackageRecord, ShortfallRecord } from "./records.ts";
import type { MovementRecord as Movement, PackageRecord as Package, ShortfallRecord as Shortfall } from "./records.ts";

export const PackageWire = PackageRecord.extend({ size: WireAmount, remaining: WireAmount });
export type PackageWire = z.infer<typeof PackageWire>;

export const MovementWire = MovementRecord.extend({ amount: WireAmount.nullable() });
export type MovementWire = z.infer<typeof MovementWire>;

const HoldingWire = StockedView.shape.holdings.element.extend({ amount: WireAmount, frozen: WireAmount, own_amount: WireAmount });
export const AvailableWire = z.discriminatedUnion("status", [NotStockedView, StockedView.extend({ amount: WireAmount, holdings: z.array(HoldingWire) })]);
export type AvailableWire = z.infer<typeof AvailableWire>;

export const StockOnWire = StockOn.extend({ foods: z.array(AvailableWire), lots: z.array(Lot.extend({ amount: WireAmount })) });
export type StockOnWire = z.infer<typeof StockOnWire>;

export const ExpiryItemWire = ExpiryItem.extend({ package: PackageWire });
export const ExpiryListWire = ExpiryList.extend({ items: z.array(ExpiryItemWire) });
export type ExpiryListWire = z.infer<typeof ExpiryListWire>;

const [RecentPackage, RecentUnknown] = RecentScan.options;
export const RecentScanWire = z.discriminatedUnion("kind", [RecentPackage.extend({ package: PackageWire }), RecentUnknown]);
export type RecentScanWire = z.infer<typeof RecentScanWire>;
export const RecentScansWire = RecentScans.extend({ items: z.array(RecentScanWire) });
export type RecentScansWire = z.infer<typeof RecentScansWire>;

export const ShortfallWire = ShortfallRecord.extend({ amount: WireAmount });
export type ShortfallWire = z.infer<typeof ShortfallWire>;

const [PlannedNotStocked, PlannedStocked] = PlannedFood.options;
const PlannedFoodWire = z.discriminatedUnion("status", [
  PlannedNotStocked,
  PlannedStocked.extend({ needed: WireAmount, short: WireAmount, deductions: z.array(PlannedStocked.shape.deductions.element.extend({ package: PackageWire, amount: WireAmount })) }),
]);
export const DeductionPlanWire = DeductionPlan.extend({ foods: z.array(PlannedFoodWire) });
export type DeductionPlanWire = z.infer<typeof DeductionPlanWire>;

export const KeepStockedWire = KeepStockedView.extend({ min_amount: WireAmount.nullable() });
export type KeepStockedWire = z.infer<typeof KeepStockedWire>;
export const BelowMinimumWire = BelowMinimum.extend({ min_amount: WireAmount, amount: WireAmount });
export type BelowMinimumWire = z.infer<typeof BelowMinimumWire>;

export function keepStockedToWire(view: KeepStocked): KeepStockedWire {
  return { ...view, min_amount: view.min_amount === null ? null : toNumber(view.min_amount) };
}

export function belowMinimumToWire(row: Below): BelowMinimumWire {
  return { ...row, min_amount: toNumber(row.min_amount), amount: toNumber(row.amount) };
}

export function packageToWire(row: Package): PackageWire {
  return { ...row, size: toNumber(row.size), remaining: toNumber(row.remaining) };
}

export function movementToWire(row: Movement): MovementWire {
  return { ...row, amount: row.amount === null ? null : toNumber(row.amount) };
}

export function availableToWire(view: Available): AvailableWire {
  if (view.status === "not_stocked") {
    return view;
  }
  const holdings = view.holdings.map((holding) => ({ ...holding, amount: toNumber(holding.amount), frozen: toNumber(holding.frozen), own_amount: toNumber(holding.own_amount) }));
  return { ...view, amount: toNumber(view.amount), holdings };
}

export function stockOnToWire(stock: StockThen): StockOnWire {
  return { foods: stock.foods.map(availableToWire), lots: stock.lots.map((lot) => ({ ...lot, amount: toNumber(lot.amount) })) };
}

export function expiryListToWire(list: Expiry): ExpiryListWire {
  return { ...list, items: list.items.map((item) => ({ ...item, package: packageToWire(item.package) })) };
}

export function recentScansToWire(recent: Recent): RecentScansWire {
  return { ...recent, items: recent.items.map((item) => (item.kind === "package" ? { ...item, package: packageToWire(item.package) } : item)) };
}

export function shortfallToWire(row: Shortfall): ShortfallWire {
  return { ...row, amount: toNumber(row.amount) };
}

export function deductionPlanToWire(plan: Plan): DeductionPlanWire {
  return {
    foods: plan.foods.map((food) =>
      food.status === "not_stocked"
        ? food
        : {
            ...food,
            needed: toNumber(food.needed),
            short: toNumber(food.short),
            deductions: food.deductions.map((entry) => ({ ...entry, package: packageToWire(entry.package), amount: toNumber(entry.amount) })),
          },
    ),
  };
}
