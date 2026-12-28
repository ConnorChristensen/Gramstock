"use client";
// What a chosen row holds (D13). A category lists its products, worst first; a product lists its packages with their sealed,
// opened and frozen marks, the amount left, what each date means and how far away it is, and the actions, correcting the amount or the date among them. Shown in a panel beside the list on a
// wide screen and in a sheet over it on a small one; this is the content of both.
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, PackageOpen, Snowflake, Sun, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { useStockApi } from "./api.tsx";
import { AmountEditor, DateEditor } from "./package-editors.tsx";
import { formatAmount, formatDay, formatRelative } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { productMeta } from "./product-name.ts";
import { amountText, BADGE, statusCountText, statusText, TINT, type Actions, type DateType } from "./stock-display.ts";
import { daysBetween, factsOf, worstFirst, type Item, type PackageRow, type Row, type Status, type Product } from "./stock-model.ts";

export interface DetailsProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly today: string | null;
  readonly statuses: ReadonlyMap<PackageId, Status | null>;
  readonly categoryNames: ReadonlyMap<FoodId, string>;
  readonly actions: Actions;
  /** One row per product is showing, so names stand without size and brand, which have a line of their own. */
  readonly byProduct: boolean;
  /** A product as the person chose to see it (B19). */
  readonly nameOf: (product: Product) => string;
  /** What is shown: a category's row, or one product (reached from the list or from a category). */
  readonly category: Row | null;
  readonly product: Item | null;
  readonly onChooseProduct: (id: FoodId) => void;
  readonly onBack: () => void;
  /** What the last action did, or the reason it was refused. */
  readonly done: string | null;
  readonly error: ReactNode;
  /** A food that gets no link to its form, because what is around the details already leads there. */
  readonly noLinkTo?: FoodId;
}

/** The name of what is showing, for the panel's or the sheet's heading. */
export function detailsTitle(props: DetailsProps): string {
  const { product, category, t } = props;
  if (product !== null) {
    return props.byProduct ? product.product.name : props.nameOf(product.product);
  }
  if (category === null) {
    return "";
  }
  return category.partial ? t("partial_category", { name: category.name }) : category.name;
}

/** "2.25 L in 3 packages", after the size and brand where the title leaves them out. */
export function detailsSummary(props: DetailsProps): string {
  const { product, category, t, locale } = props;
  const facts = product !== null ? factsOf([product], props.statuses) : category?.facts;
  if (facts === undefined) {
    return "";
  }
  const stock = facts.counted === 0 ? t("package_probably_empty") : t("details_summary", { amount: amountText(t, facts, locale), count: facts.counted });
  return [product !== null && props.byProduct ? productMeta(product.product, locale) : "", stock].filter((part) => part !== "").join(" · ");
}

/** The heading with its way back and, in the panel, the close button (a sheet brings its own). */
export function DetailsHeader(props: DetailsProps & { title: ReactNode; description: ReactNode; onClose: (() => void) | null }) {
  const { category, product, t } = props;
  return (
    <div className="flex items-start gap-2 p-4">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        {product !== null && category !== null ? (
          <Button type="button" variant="ghost" size="sm" className="-ms-2 text-muted-foreground max-md:h-11" onClick={props.onBack}>
            <ChevronLeft className="rtl:-scale-x-100" aria-hidden="true" />
            <bdi>{category.partial ? t("partial_category", { name: category.name }) : category.name}</bdi>
          </Button>
        ) : null}
        {props.title}
        {props.description}
      </div>
      {props.onClose === null ? null : (
        <Button type="button" variant="ghost" size="icon" className="-mt-1 -me-1" aria-label={t("details_close")} onClick={props.onClose}>
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

export function DetailsBody(props: DetailsProps) {
  const { t, category, product } = props;
  const food = product?.id ?? category?.categoryId ?? null;
  return (
    <>
      {props.done === null ? null : (
        <p role="status" className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-sm">
          <Check className="size-4 shrink-0" aria-hidden="true" />
          {props.done}
        </p>
      )}
      {props.error === null ? null : <div className="mx-4 mb-3">{props.error}</div>}
      {product !== null ? <Packages {...props} item={product} /> : category === null ? null : <Products {...props} row={category} />}
      {food === null || food === props.noLinkTo ? null : (
        <div className="mt-auto border-t p-4">
          <Button asChild variant="ghost" className="w-full max-md:h-11">
            <a href={`/foods/${food}`}>
              {product === null ? t("open_category") : t("open_food")}
              <ChevronRight className="rtl:-scale-x-100" aria-hidden="true" />
            </a>
          </Button>
        </div>
      )}
    </>
  );
}

function Products(props: DetailsProps & { row: Row }) {
  const { t, locale, row } = props;
  const rows: Row[] = row.items.map((item) => ({ key: item.id, categoryId: null, name: item.product.name, items: [item], facts: factsOf([item], props.statuses), partial: false }));
  return (
    <ul className="mx-4 mb-4 overflow-clip rounded-lg border">
      {worstFirst(rows).map((entry) => {
        const item = entry.items[0];
        if (item === undefined) {
          return null;
        }
        const { facts } = entry;
        const name = props.byProduct ? item.product.name : props.nameOf(item.product);
        const others = item.categories.filter((id) => id !== row.categoryId).map((id) => props.categoryNames.get(id) ?? "");
        const when = facts.nextDate !== null && props.today !== null ? formatRelative(daysBetween(props.today, facts.nextDate), locale) : facts.nextDate === null && facts.counted > 0 ? t("never_expires") : "";
        const status = statusCountText(t, facts);
        return (
          <li key={item.id} className="border-b last:border-b-0">
            <button type="button" className={`flex w-full items-center gap-2 px-3 py-2 text-start outline-none focus-visible:underline max-md:min-h-14 ${facts.status === null ? "hover:bg-muted/50" : TINT[facts.status]}`} onClick={() => { props.onChooseProduct(item.id); }}>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium break-words" dir="auto">{name}</span>
                  <span className="shrink-0 tabular-nums">{amountText(t, facts, locale)}</span>
                </span>
                <span className="flex min-h-5 items-center justify-between gap-3 text-muted-foreground">
                  <span className="truncate">{[...others, when].filter((part) => part !== "").join(" · ")}</span>
                  {facts.status === null ? null : <StatusBadge status={facts.status}>{status}</StatusBadge>}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function StatusBadge(props: { status: Status; children: ReactNode }) {
  return <span className={`inline-flex h-5 w-fit shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap ${BADGE[props.status]}`}>{props.children}</span>;
}

interface Editing {
  readonly id: PackageId;
  readonly what: "amount" | "date";
}

function Packages(props: DetailsProps & { item: Item }) {
  const api = useStockApi();
  // What the date means is looked up for the product being shown, not for every food in the list.
  const shelfLife = useQuery(api.stock.effectiveShelfLife.queryOptions({ input: { food_id: props.item.id } }));
  const dateType: DateType = shelfLife.data?.date_type ?? null;
  // One correction is open at a time.
  const [editing, setEditing] = useState<Editing | null>(null);
  return (
    <ul className="flex flex-col gap-3 px-4 pb-4">
      {props.item.packages.map((pack) => (
        <PackageCard key={pack.id} {...props} pack={pack} dateType={dateType} editing={editing?.id === pack.id ? editing.what : null} onEdit={(what) => { setEditing(what === null ? null : { id: pack.id, what }); }} />
      ))}
    </ul>
  );
}

function PackageCard(props: DetailsProps & { item: Item; pack: PackageRow; dateType: DateType; editing: Editing["what"] | null; onEdit: (what: Editing["what"] | null) => void }) {
  const { pack, item, t, locale, actions, today, editing, onEdit } = props;
  const { measure, name } = item.product;
  const status = pack.remaining > 0 ? (props.statuses.get(pack.id) ?? null) : null;
  const amount =
    pack.remaining === 0
      ? t("package_probably_empty")
      : pack.remaining === pack.size
        ? formatAmount(pack.size, measure, locale)
        : t("package_remaining", { remaining: formatAmount(pack.remaining, measure, locale), size: formatAmount(pack.size, measure, locale) });
  const title = [pack.opened_at === null ? t("package_sealed") : t("package_opened"), pack.frozen ? t("package_frozen") : null].filter((part) => part !== null).join(" · ");
  let date: string = t("never_expires");
  let relative: string | null = null;
  let day = "";
  if (pack.date !== null) {
    day = formatDay(pack.date, today, locale);
    date = props.dateType === "best_before" ? t("date_best_before", { date: day }) : props.dateType === "use_by" ? t("date_use_by", { date: day }) : t("date_unknown_type", { date: day });
    relative = today === null ? null : formatRelative(daysBetween(today, pack.date), locale);
    // C11: a date worked out from a shelf life says so.
    if (pack.date_origin === "default") {
      date = t("date_estimated", { date });
    }
  }
  const dated = props.dateType === "best_before" || props.dateType === "use_by";
  const part = pack.remaining < pack.size;
  const change = (label: string, spoken: string, what: Editing["what"]) => (
    <Button type="button" size="sm" variant="outline" className="shrink-0 max-md:h-11 max-md:text-sm" disabled={actions.busy} aria-label={spoken} onClick={() => { onEdit(what); }}>
      {label}
    </Button>
  );
  const saved = () => { onEdit(null); };
  const action = (label: string, spoken: string, icon: ReactNode, run: (id: PackageId) => void) => (
    <Button type="button" size="sm" variant="outline" className="flex-1 px-1.5 max-md:h-11 max-md:basis-[45%] max-md:text-sm" disabled={actions.busy} aria-label={spoken} onClick={() => { run(pack.id); }}>
      {icon}
      {label}
    </Button>
  );
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{title}</p>
        {status === null ? null : <StatusBadge status={status}>{statusText(t, status)}</StatusBadge>}
      </div>
      {editing === "amount" ? (
        <AmountEditor t={t} locale={locale} measure={measure} size={item.product.size ?? pack.size} remaining={pack.remaining} sealed={pack.opened_at === null} loose={item.product.size === null} busy={actions.busy} onSave={(value) => { actions.setAmount(pack.id, value, saved); }} onCancel={saved} />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 tabular-nums">{amount}</p>
            {editing === null ? change(t("action_change_amount"), t("action_label_change_amount", { title, amount }), "amount") : null}
          </div>
          {part && pack.remaining > 0 ? (
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-foreground" style={{ width: `${String(Math.round((pack.remaining / pack.size) * 100))}%` }} />
            </div>
          ) : null}
        </div>
      )}
      {editing === "date" ? (
        <DateEditor t={t} locale={locale} dateType={props.dateType} date={pack.date} today={today} busy={actions.busy} onSave={(value) => { actions.setDate(pack.id, value, saved); }} onCancel={saved} />
      ) : (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p>{date}</p>
            {relative === null ? null : <p className="text-muted-foreground">{relative}</p>}
          </div>
          {editing === null && dated ? change(t("action_change_date"), t("action_label_change_date", { title, date: pack.date === null ? date : day }), "date") : null}
        </div>
      )}
      {editing !== null ? null : (
        <div className="flex gap-1 max-md:flex-wrap">
          {pack.opened_at === null ? action(t("action_open"), t("action_label_open", { name }), <PackageOpen aria-hidden="true" />, actions.open) : null}
          {pack.frozen
            ? action(t("action_thaw"), t("action_label_thaw", { name }), <Sun aria-hidden="true" />, actions.thaw)
            : action(t("action_freeze"), t("action_label_freeze", { name }), <Snowflake aria-hidden="true" />, actions.freeze)}
          {action(t("action_used_up"), t("action_label_used_up", { name }), <Check aria-hidden="true" />, actions.usedUp)}
          {action(t("action_binned"), t("action_label_binned", { name }), <Trash2 aria-hidden="true" />, actions.binned)}
        </div>
      )}
    </li>
  );
}
