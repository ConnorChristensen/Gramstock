// How stock's records cross the HTTP API. The module and its storage hold an amount as whole
// thousandths; the API carries it as a JSON number in g or ml with at most 3 decimals (ERD section 9).
// Each wire schema below is the record's own schema with its amount fields replaced, so a field renamed
// in `records.ts` breaks this file at build time. The `…ToWire` functions are the only place thousandths
// become numbers.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { ExpiryItem, ExpiryList, NotStockedView, RecentScan, RecentScans, StockedView } from "./inputs.ts";
import type { AvailableView as Available, ExpiryList as Expiry, RecentScans as Recent } from "./inputs.ts";
import { MovementRecord, PackageRecord } from "./records.ts";
import type { MovementRecord as Movement, PackageRecord as Package } from "./records.ts";

export const PackageWire = PackageRecord.extend({ size: WireAmount, remaining: WireAmount });
export type PackageWire = z.infer<typeof PackageWire>;

export const MovementWire = MovementRecord.extend({ amount: WireAmount.nullable() });
export type MovementWire = z.infer<typeof MovementWire>;

const HoldingWire = StockedView.shape.holdings.element.extend({ amount: WireAmount, frozen: WireAmount });
export const AvailableWire = z.discriminatedUnion("status", [NotStockedView, StockedView.extend({ amount: WireAmount, holdings: z.array(HoldingWire) })]);
export type AvailableWire = z.infer<typeof AvailableWire>;

export const ExpiryItemWire = ExpiryItem.extend({ package: PackageWire });
export const ExpiryListWire = ExpiryList.extend({ items: z.array(ExpiryItemWire) });
export type ExpiryListWire = z.infer<typeof ExpiryListWire>;

const [RecentPackage, RecentUnknown] = RecentScan.options;
export const RecentScanWire = z.discriminatedUnion("kind", [RecentPackage.extend({ package: PackageWire }), RecentUnknown]);
export type RecentScanWire = z.infer<typeof RecentScanWire>;
export const RecentScansWire = RecentScans.extend({ items: z.array(RecentScanWire) });
export type RecentScansWire = z.infer<typeof RecentScansWire>;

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
  const holdings = view.holdings.map((holding) => ({ ...holding, amount: toNumber(holding.amount), frozen: toNumber(holding.frozen) }));
  return { ...view, amount: toNumber(view.amount), holdings };
}

export function expiryListToWire(list: Expiry): ExpiryListWire {
  return { ...list, items: list.items.map((item) => ({ ...item, package: packageToWire(item.package) })) };
}

export function recentScansToWire(recent: Recent): RecentScansWire {
  return { ...recent, items: recent.items.map((item) => (item.kind === "package" ? { ...item, package: packageToWire(item.package) } : item)) };
}
