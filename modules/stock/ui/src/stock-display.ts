// What the table, the details and the filters share: the actions a package offers, how amounts, dates and statuses are worded,
// and the colour of each status.
import type { PackageId } from "@gramstock/shared/ids";
import { formatAmount } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import type { Facts, Status } from "./stock-model.ts";

export interface Actions {
  readonly busy: boolean;
  readonly open: (id: PackageId) => void;
  readonly freeze: (id: PackageId) => void;
  readonly thaw: (id: PackageId) => void;
  readonly usedUp: (id: PackageId) => void;
  readonly binned: (id: PackageId) => void;
  /** D18: `onSaved` runs once the host has taken the change. */
  readonly setAmount: (id: PackageId, amount: number, onSaved: () => void) => void;
  readonly setDate: (id: PackageId, date: string, onSaved: () => void) => void;
}

export type DateType = "best_before" | "use_by" | "none" | null;

/** The background of a row: red expired, amber overdue, yellow expiring soon. */
export const TINT: Record<Status, string> = {
  expired: "bg-red-50 dark:bg-red-950/40",
  overdue: "bg-amber-100 dark:bg-orange-950/70",
  expiring_soon: "bg-yellow-50 dark:bg-yellow-900/15",
};
/** The coloured edge at a row's start side. */
export const EDGE: Record<Status, string> = { expired: "border-s-red-600", overdue: "border-s-amber-600", expiring_soon: "border-s-yellow-400" };
export const DOT: Record<Status, string> = { expired: "bg-red-600", overdue: "bg-amber-600", expiring_soon: "bg-yellow-400" };
export const BADGE: Record<Status, string> = {
  expired: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  overdue: "bg-amber-300 text-amber-950 dark:bg-orange-800 dark:text-orange-50",
  expiring_soon: "bg-yellow-100 text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100",
};

export function statusText(t: StockMessages, status: Status): string {
  switch (status) {
    case "overdue":
      return t("badge_overdue");
    case "expired":
      return t("badge_expired");
    case "expiring_soon":
      return t("badge_expiring_soon");
  }
}

/** "2 expiring soon": how many packages have the worst status. */
export function statusCountText(t: StockMessages, facts: Facts): string | null {
  return facts.status === null ? null : t(`count_${facts.status}`, { count: facts.statusCount });
}

export function amountText(t: StockMessages, facts: Facts, locale: Locale): string {
  return facts.amounts.length === 0 ? t("package_probably_empty") : facts.amounts.map((entry) => formatAmount(entry.amount, entry.measure, locale)).join(" + ");
}
