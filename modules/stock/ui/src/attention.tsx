"use client";
// What stock puts under "Needs attention" on Home (H2): the packages that are expired, overdue or expiring soon, those
// among them that are open saying how much is left, and a "check stock" line for each shortfall (D11). Each is a list
// item, or nothing when there is nothing to say.
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import type { ExpiryListWire } from "@gramstock/stock-contract/wire";
import type { CookId, FoodId } from "@gramstock/shared/ids";
import { AttentionLine } from "@gramstock/ui/components/attention-line";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useStockApi } from "./api.tsx";
import { formatAmount, formatDay, formatRelative } from "./format.ts";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";
import { useProductName } from "./product-name.ts";
import { BADGE, statusText } from "./stock-display.ts";

type Item = ExpiryListWire["items"][number];

/** The worst first, as the badges go. */
const ORDER = { expired: 0, overdue: 1, expiring_soon: 2 } as const;

/** While a line is being read, or when it couldn't be: a list item, so the card doesn't say that nothing needs attention. */
function Pending({ t, failed }: { t: StockMessages; failed: boolean }) {
  return (
    <li className="px-4 py-2">
      {failed ? (
        <p role="alert" className="text-sm text-destructive">{t("load_failed")}</p>
      ) : (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-10 w-full" />
        </div>
      )}
    </li>
  );
}

/** "Use by 20 Dec, 2 days ago", "Use by tomorrow", "750 ml open, use by 27 Dec". */
function detailOf(t: StockMessages, locale: string, item: Item, today: string, open: string | null): string {
  const { date } = item.package;
  if (date === null) {
    return t("no_date");
  }
  const day = item.days_left === 0 || item.days_left === 1 ? formatRelative(item.days_left, locale) : formatDay(date, today, locale);
  // C11: a date worked out from a shelf life says so.
  const said = item.package.date_origin === "default" ? t("date_estimated", { date: day }) : day;
  const useBy = item.date_type === "use_by";
  const line = open === null ? t(useBy ? "date_use_by" : "date_best_before", { date: said }) : t(useBy ? "attention_open_use_by" : "attention_open_best_before", { amount: open, date: said });
  return item.days_left < 0 ? t("attention_past", { line, ago: formatRelative(item.days_left, locale) }) : line;
}

export function ExpiryLines(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const expiry = useQuery(api.stock.expiryList.queryOptions({ input: {} }));
  const ids = useMemo(() => [...new Set((expiry.data?.items ?? []).map((item) => item.package.product_id))].sort(), [expiry.data]);
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids }, enabled: ids.length > 0 }));
  const nameOf = useProductName(locale);
  if (expiry.data === undefined || (ids.length > 0 && foods.data === undefined)) {
    return <Pending t={t} failed={expiry.isError || foods.isError} />;
  }
  const { today, items } = expiry.data;
  const byId = new Map((foods.data ?? []).map((view) => [view.food.id, view]));
  const worst = new Map<FoodId, Item["status"]>();
  for (const item of items) {
    const before = worst.get(item.package.product_id);
    if (before === undefined || ORDER[item.status] < ORDER[before]) {
      worst.set(item.package.product_id, item.status);
    }
  }
  return [...items]
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.days_left - b.days_left)
    .map((item) => {
      const view = byId.get(item.package.product_id);
      const product = view?.kind === "product" ? view : null;
      const open = item.package.opened_at === null || product === null ? null : formatAmount(item.package.remaining, product.food.measure, locale);
      return (
        <AttentionLine
          key={item.package.id}
          // The stock view filters a product by its worst package, so the link asks for that: the product is then listed.
          href={`/stock?filter=${worst.get(item.package.product_id) ?? item.status}`}
          title={<bdi>{product === null ? "" : nameOf({ name: product.food.name, measure: product.food.measure, brand: product.product.brand, size: product.product.package_size })}</bdi>}
          detail={detailOf(t, locale, item, today, open)}
          badge={<Badge className={BADGE[item.status]}>{statusText(t, item.status)}</Badge>}
        />
      );
    });
}

/**
 * D11: a food a cook took more of than there was. `cooked` is another module's words for what was being cooked; without
 * it, or for a cook it doesn't know, the line says only the day.
 */
export function ShortfallLines(props: { locale: Locale; cooked?: (cookId: CookId, date: string, otherwise: string) => ReactNode }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const shortfalls = useQuery(api.stock.listShortfalls.queryOptions());
  const ids = useMemo(() => [...new Set((shortfalls.data ?? []).map((row) => row.food_id))].sort(), [shortfalls.data]);
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids }, enabled: ids.length > 0 }));
  const nameOf = useProductName(locale);
  if (shortfalls.data === undefined || (ids.length > 0 && foods.data === undefined)) {
    return <Pending t={t} failed={shortfalls.isError || foods.isError} />;
  }
  const names = new Map(
    (foods.data ?? []).map((view) => [view.food.id, view.kind === "product" ? nameOf({ name: view.food.name, measure: view.food.measure, brand: view.product.brand, size: view.product.package_size }) : view.food.name]),
  );
  return shortfalls.data.map((row) => {
    const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(new Date(row.occurred_at));
    const otherwise = t("attention_short_on", { date });
    return (
      <AttentionLine
        key={row.id}
        href="/stock"
        title={<bdi>{t("attention_check_stock", { name: names.get(row.food_id) ?? "" })}</bdi>}
        detail={row.cook_id === null || props.cooked === undefined ? otherwise : props.cooked(row.cook_id, date, otherwise)}
      />
    );
  });
}

export function SeeAllInStock(props: { locale: Locale }) {
  const t = useMemo(() => stockMessages(props.locale), [props.locale]);
  return (
    <Button asChild variant="outline" className="h-11 w-full">
      <a href="/stock">
        {t("attention_see_all")}
        <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
      </a>
    </Button>
  );
}
