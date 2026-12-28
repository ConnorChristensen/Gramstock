"use client";
// The stock table (D13): a row per category or product at the level chosen, with its amount and next date, coloured by how urgent
// it is. Grouped, it has three columns; with one row per product it also shows each one's brand and package size. On a phone only
// the name and the amount stay. Choosing a row shows its details; the view decides where.
import { ArrowUp, Snowflake } from "lucide-react";
import type { ReactNode } from "react";
import { formatAmount, formatRelative } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { productMeta } from "./product-name.ts";
import { amountText, EDGE, statusCountText, TINT } from "./stock-display.ts";
import { daysBetween, type Row, type Sort, type SortBy } from "./stock-model.ts";

export interface TableProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  /** The household's today, or null until it is known. */
  readonly today: string | null;
  readonly rows: readonly Row[];
  /** One row per product, with brand and package size in columns of their own. */
  readonly byProduct: boolean;
  readonly sort: Sort;
  readonly onSort: (by: SortBy) => void;
  /** The key of the row whose details are showing. */
  readonly selected: string | null;
  readonly onSelect: (row: Row) => void;
}

const HEAD = "h-9 border-b px-2 font-medium max-md:h-11";

export function StockTable(props: TableProps) {
  const { t, byProduct } = props;
  const head = (by: SortBy, label: string, className: string, width: string) => (
    <th scope="col" aria-sort={props.sort.by === by ? (props.sort.ascending ? "ascending" : "descending") : "none"} className={`${HEAD} ${className} ${width}`}>
      <SortButton label={label} sort={props.sort} by={by} onSort={props.onSort} />
    </th>
  );
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 overflow-clip rounded-lg border text-sm">
      <thead>
        <tr>
          {head("name", t("column_product"), "ps-3 text-start", byProduct ? "md:w-[30%]" : "md:w-[39%]")}
          {byProduct ? head("brand", t("column_brand"), "text-start max-md:hidden md:ps-6", "w-[20%]") : null}
          {byProduct ? head("size", t("column_size"), "text-end max-md:hidden", "w-[12%]") : null}
          {head("amount", byProduct ? t("column_remaining") : t("column_amount"), "text-end max-md:pe-3", byProduct ? "max-md:w-1/3 md:w-[15%]" : "max-md:w-1/3 md:w-[23%]")}
          {head("date", t("column_next_date"), "text-start max-md:hidden md:ps-6", byProduct ? "md:w-[23%]" : "md:w-[38%]")}
        </tr>
      </thead>
      <tbody className="[&>tr:last-child>*]:border-b-0">
        {props.rows.map((row) => (
          <FoodRow key={row.key} {...props} row={row} />
        ))}
      </tbody>
    </table>
  );
}

function SortButton(props: { label: ReactNode; sort: Sort; by: SortBy; onSort: (by: SortBy) => void }) {
  return (
    <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:h-11" onClick={() => { props.onSort(props.by); }}>
      {props.label}
      {props.sort.by === props.by ? <ArrowUp className={`size-3.5 ${props.sort.ascending ? "" : "rotate-180"}`} aria-hidden="true" /> : null}
    </button>
  );
}

function FoodRow(props: TableProps & { row: Row }) {
  const { row, t, locale, byProduct } = props;
  const { facts } = row;
  const product = row.categoryId === null ? row.items[0]?.product : undefined;
  const name = row.partial ? t("partial_category", { name: row.name }) : row.name;
  const selected = props.selected === row.key;
  const status = statusCountText(t, facts);
  const meta = byProduct && product !== undefined ? productMeta(product, locale) : "";
  const relative = facts.nextDate === null || props.today === null ? "" : formatRelative(daysBetween(props.today, facts.nextDate), locale);
  const date =
    facts.nextDate !== null ? (facts.nextDateEstimated && relative !== "" ? t("date_estimated_short", { date: relative }) : relative) : facts.counted > 0 ? t("never_expires") : "";
  const cell = "border-b px-2 whitespace-nowrap";
  return (
    <tr
      className={`cursor-pointer ${facts.status === null ? (selected ? "bg-muted" : "hover:bg-muted/50") : TINT[facts.status]} ${selected ? "outline-2 -outline-offset-2 outline-foreground/60" : ""}`}
      data-state={selected ? "selected" : undefined}
      onClick={() => { props.onSelect(row); }}
    >
      <th scope="row" className={`h-9 border-b border-s-4 ps-2 pe-2 text-start max-md:h-14 ${facts.status === null ? "border-s-transparent" : EDGE[facts.status]}`}>
        <div className="flex min-w-0 items-baseline gap-2 max-md:flex-col max-md:gap-0.5">
          <button type="button" className="min-w-0 max-w-full text-start font-medium break-words outline-none focus-visible:underline" aria-label={t("row_details", { name })} aria-pressed={selected}>
            <span dir="auto">{name}</span>
          </button>
          {meta === "" ? null : <span className="text-xs font-normal text-muted-foreground md:hidden">{meta}</span>}
          <span className="flex shrink-0 items-center gap-1.5 text-xs font-normal text-muted-foreground tabular-nums">
            {row.categoryId === null && facts.opened > 0 ? <span>{t("opened_count", { count: facts.opened })}</span> : null}
            {facts.frozen ? (
              <span className="inline-flex">
                <Snowflake className="size-3" aria-hidden="true" />
                <span className="sr-only">{t("some_frozen")}</span>
              </span>
            ) : null}
            {status === null ? null : <span className="sr-only">{status}</span>}
          </span>
        </div>
      </th>
      {byProduct ? <td className={`${cell} max-md:hidden md:ps-6`}><span className="block truncate">{product?.brand ?? "—"}</span></td> : null}
      {byProduct ? <td className={`${cell} text-end tabular-nums max-md:hidden`}>{product === undefined || product.size === null ? "—" : formatAmount(product.size, product.measure, locale)}</td> : null}
      <td className={`${cell} text-end tabular-nums max-md:pe-3`}>{amountText(t, facts, locale)}</td>
      <td className={`${cell} max-md:hidden md:ps-6`}><span className="block truncate">{date}</span></td>
    </tr>
  );
}
