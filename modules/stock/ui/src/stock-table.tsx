"use client";
// One section of the stock view as a dense table: a row per food with its amount and next date, coloured by how urgent it is.
// Choosing a row selects the food; the view shows its details in a side panel or a modal.
import { ArrowDown } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@gramstock/ui/components/table";
import { formatAmount, formatDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { statusText, TEXT_TONE } from "./stock-display.ts";
import { daysBetween, type SortBy, type Status, type StockRow } from "./stock-model.ts";

export interface TableProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  /** The household's today, or null until it is known. */
  readonly today: string | null;
  readonly rows: readonly StockRow[];
  readonly sortBy: SortBy;
  readonly onSort: (by: SortBy) => void;
  /** The key of the row whose details are showing. */
  readonly selected: string | null;
  readonly onSelect: (key: string) => void;
}

export function StockTable(props: TableProps) {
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
          <FoodRow key={row.key} {...props} row={row} />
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

function FoodRow(props: TableProps & { row: StockRow }) {
  const { row, t, locale } = props;
  const { name, measure } = row.product;
  const status = row.status;
  const isSelected = props.selected === row.key;
  const relative = props.today !== null && row.nextDate !== null ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(daysBetween(props.today, row.nextDate), "day") : null;
  return (
    <TableRow className={`cursor-pointer ${status === null ? "" : ROW_TONE[status]} ${isSelected ? "ring-2 ring-inset ring-ring" : ""}`} data-state={isSelected ? "selected" : undefined} onClick={() => { props.onSelect(row.key); }}>
      <TableCell className={`border-s-4 py-1 ${status === null ? "border-s-transparent" : EDGE_TONE[status]}`}>
        <button type="button" className="block w-full truncate text-start font-medium" aria-label={t("row_details", { name })} aria-pressed={isSelected}>
          {name}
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

