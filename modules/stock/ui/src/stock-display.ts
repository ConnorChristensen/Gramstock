// What the table and the details panel share: the actions a package offers, and how a date and a status are worded.
import type { PackageId } from "@gramstock/shared/ids";
import { formatDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import type { Status } from "./stock-model.ts";

export interface Actions {
  readonly busy: boolean;
  readonly open: (id: PackageId) => void;
  readonly freeze: (id: PackageId) => void;
  readonly thaw: (id: PackageId) => void;
  readonly usedUp: (id: PackageId) => void;
  readonly binned: (id: PackageId) => void;
}

export type DateType = "best_before" | "use_by" | "none" | null;

/** Text colours for a status: red expired, amber overdue, yellow expiring soon. */
export const TEXT_TONE: Record<Status, string> = {
  expired: "text-red-700 dark:text-red-400",
  overdue: "text-amber-700 dark:text-amber-400",
  expiring_soon: "text-yellow-700 dark:text-yellow-400",
};

export function dateText(t: StockMessages, date: string | null, dateType: DateType, locale: Locale): string {
  if (date === null) {
    return t("no_date");
  }
  const formatted = formatDate(date, locale);
  switch (dateType) {
    case "best_before":
      return t("date_best_before", { date: formatted });
    case "use_by":
      return t("date_use_by", { date: formatted });
    case "none":
    case null:
      return t("date_unknown_type", { date: formatted });
  }
}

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
