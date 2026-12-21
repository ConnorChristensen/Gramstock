"use client";
// One section of the stock view as a dense table: a row per food with its amount and next date, coloured by how urgent it is.
// A row opens to its packages, each with its marks, date and actions (open, freeze or thaw, used up, binned).
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ChevronRight } from "lucide-react";
import { Fragment } from "react";
import type { PackageId } from "@gramstock/shared/ids";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@gramstock/ui/components/table";
import { useStockApi } from "./api.tsx";
import { formatAmount, formatDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { daysBetween, type PackageRow, type SortBy, type Status, type StockRow } from "./stock-model.ts";

export interface Actions {
  readonly busy: boolean;
  readonly open: (id: PackageId) => void;
  readonly freeze: (id: PackageId) => void;
  readonly thaw: (id: PackageId) => void;
  readonly usedUp: (id: PackageId) => void;
  readonly binned: (id: PackageId) => void;
}

interface Shared {
  readonly t: StockMessages;
  readonly locale: Locale;
  /** The household's today, or null until it is known. */
  readonly today: string | null;
  readonly statuses: ReadonlyMap<PackageId, Status | null>;
  readonly actions: Actions;
}

type DateType = "best_before" | "use_by" | "none" | null;

export function StockTable(props: Shared & { rows: readonly StockRow[]; sortBy: SortBy; onSort: (by: SortBy) => void; expanded: ReadonlySet<string>; onToggle: (key: string) => void }) {
  const { t, rows } = props;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead aria-sort={props.sortBy === "name" ? "ascending" : "none"}>
            <SortButton label={t("column_product")} action={t("sort_by_name")} active={props.sortBy === "name"} onClick={() => { props.onSort("name"); }} />
          </TableHead>
          <TableHead className="text-end">{t("column_amount")}</TableHead>
          <TableHead aria-sort={props.sortBy === "date" ? "ascending" : "none"}>
            <SortButton label={t("column_next_date")} action={t("sort_by_date")} active={props.sortBy === "date"} onClick={() => { props.onSort("date"); }} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <Fragment key={row.key}>
            <FoodRow {...props} row={row} open={props.expanded.has(row.key)} />
            {props.expanded.has(row.key) ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="bg-muted/30 p-0">
                  <Packages {...props} row={row} />
                </TableCell>
              </TableRow>
            ) : null}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

function SortButton(props: { label: string; action: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className="inline-flex items-center gap-1 font-medium" aria-label={props.action} onClick={props.onClick}>
      {props.label}
      {props.active ? <ArrowDown className="size-3.5" aria-hidden="true" /> : null}
    </button>
  );
}

/** Row tint and a coloured edge on the start side: red expired, amber overdue, yellow expiring soon. */
const ROW_TONE: Record<Status, string> = {
  expired: "bg-red-50 hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-950/50",
  overdue: "bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/30 dark:hover:bg-amber-950/50",
  expiring_soon: "bg-yellow-50 hover:bg-yellow-100 dark:bg-yellow-950/30 dark:hover:bg-yellow-950/50",
};
const EDGE_TONE: Record<Status, string> = { expired: "border-s-red-500", overdue: "border-s-amber-500", expiring_soon: "border-s-yellow-500" };
const TEXT_TONE: Record<Status, string> = { expired: "text-red-700 dark:text-red-400", overdue: "text-amber-700 dark:text-amber-400", expiring_soon: "text-yellow-700 dark:text-yellow-400" };

function FoodRow(props: Shared & { row: StockRow; open: boolean; onToggle: (key: string) => void }) {
  const { row, t, locale, open } = props;
  const { name, measure } = row.product;
  const status = row.status;
  const relative = props.today !== null && row.nextDate !== null ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(daysBetween(props.today, row.nextDate), "day") : null;
  return (
    <TableRow className={status === null ? "" : ROW_TONE[status]}>
      <TableCell className={`border-s-4 py-1 ${status === null ? "border-s-transparent" : EDGE_TONE[status]}`}>
        <button
          type="button"
          className="flex w-full items-center gap-1 text-start font-medium"
          aria-expanded={open}
          aria-label={open ? t("row_collapse", { name }) : t("row_expand", { name })}
          onClick={() => { props.onToggle(row.key); }}
        >
          <ChevronRight className={`size-4 shrink-0 transition-transform rtl:-scale-x-100 ${open ? "rotate-90 rtl:rotate-90" : ""}`} aria-hidden="true" />
          <span className="truncate">{name}</span>
        </button>
      </TableCell>
      <TableCell className="py-1 text-end tabular-nums whitespace-nowrap">
        {row.amount === 0 ? (
          <span className="text-muted-foreground">{t("package_probably_empty")}</span>
        ) : (
          <>
            {formatAmount(row.amount, measure, locale)}
            {row.opened > 0 ? <span className="ms-1 text-xs text-muted-foreground">{t("opened_count", { count: row.opened })}</span> : null}
          </>
        )}
      </TableCell>
      <TableCell className="py-1 whitespace-nowrap">
        {row.nextDate === null ? (
          <span className="text-muted-foreground">{t("no_date")}</span>
        ) : (
          <>
            <span>{formatDate(row.nextDate, locale)}</span>
            {relative === null ? null : <span className={`ms-1 hidden text-xs sm:inline ${status === null ? "text-muted-foreground" : TEXT_TONE[status]}`}>{relative}</span>}
          </>
        )}
        {status === null ? null : <span className="sr-only">{statusText(t, status)}</span>}
      </TableCell>
    </TableRow>
  );
}

function Packages(props: Shared & { row: StockRow }) {
  const { row } = props;
  const api = useStockApi();
  // What the date means is looked up only when a row is opened, not for every food in the list.
  const shelfLife = useQuery(api.stock.effectiveShelfLife.queryOptions({ input: { food_id: row.productId } }));
  const type = shelfLife.data?.date_type;
  const dateType: DateType = type !== undefined && "value" in type ? type.value : null;
  return (
    <ul className="divide-y">
      {row.packages.map((pack) => (
        <li key={pack.id}>
          <PackageLine {...props} pack={pack} dateType={dateType} />
        </li>
      ))}
    </ul>
  );
}

function PackageLine(props: Shared & { row: StockRow; pack: PackageRow; dateType: DateType }) {
  const { pack, row, t, locale, actions } = props;
  const { measure, name } = row.product;
  const status = props.statuses.get(pack.id) ?? null;
  const amount = pack.remaining === pack.size ? formatAmount(pack.size, measure, locale) : t("package_remaining", { remaining: formatAmount(pack.remaining, measure, locale), size: formatAmount(pack.size, measure, locale) });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
      <span className="min-w-20 font-medium tabular-nums">{amount}</span>
      <Badge variant="secondary">{pack.opened_at === null ? t("package_sealed") : t("package_opened")}</Badge>
      {pack.remaining === 0 ? <Badge variant="outline">{t("package_probably_empty")}</Badge> : null}
      {status === null ? null : <Badge variant={status === "expired" ? "destructive" : "outline"} className={status === "expired" ? "" : TEXT_TONE[status]}>{statusText(t, status)}</Badge>}
      <span className="text-sm text-muted-foreground">{dateText(t, pack.date, props.dateType, locale)}</span>
      <span className="ms-auto flex flex-wrap gap-1">
        {pack.opened_at === null ? <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_open", { name })} onClick={() => { actions.open(pack.id); }}>{t("action_open")}</Button> : null}
        {pack.frozen ? (
          <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_thaw", { name })} onClick={() => { actions.thaw(pack.id); }}>{t("action_thaw")}</Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_freeze", { name })} onClick={() => { actions.freeze(pack.id); }}>{t("action_freeze")}</Button>
        )}
        <Button type="button" size="sm" variant="outline" className="h-9" disabled={actions.busy} aria-label={t("action_label_used_up", { name })} onClick={() => { actions.usedUp(pack.id); }}>{t("action_used_up")}</Button>
        <Button type="button" size="sm" variant="ghost" className="h-9" disabled={actions.busy} aria-label={t("action_label_binned", { name })} onClick={() => { actions.binned(pack.id); }}>{t("action_binned")}</Button>
      </span>
    </div>
  );
}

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
