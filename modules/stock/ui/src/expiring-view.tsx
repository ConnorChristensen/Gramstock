"use client";
// The expiry list (D14): every package that is expired, overdue or about to be, worst first, each with its food, amount and date.
// A read-only screen: the stock view is where packages are used up or binned. The window ("within N days") is the person's choice.
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useStockApi } from "./api.tsx";
import { formatAmount, formatDate } from "./format.ts";
import { stockMessages, type Locale } from "./messages.ts";
import { statusText, TEXT_TONE } from "./stock-display.ts";
import type { Status } from "./stock-model.ts";

const PAGE = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-2 sm:p-4";
const WINDOWS = [3, 7, 14, 30] as const;
/** Worst first. */
const ORDER: readonly Status[] = ["expired", "overdue", "expiring_soon"];

export function ExpiringView(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const [days, setDays] = useState<(typeof WINDOWS)[number]>(7);
  const expiry = useQuery(api.stock.expiryList.queryOptions({ input: { within_days: days } }));
  const productIds = useMemo(() => [...new Set((expiry.data?.items ?? []).map((item) => item.package.product_id))].sort(), [expiry.data]);
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids: productIds }, enabled: productIds.length > 0 }));
  const names = useMemo(() => {
    const map = new Map<FoodId, { name: string; measure: "g" | "ml" }>();
    for (const view of foods.data ?? []) {
      if (view.kind === "product") {
        map.set(view.food.id, { name: view.food.name, measure: view.food.measure });
      }
    }
    return map;
  }, [foods.data]);

  const heading = (
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-semibold">{t("expiring_title")}</h1>
    </div>
  );
  if (expiry.isError || foods.isError) {
    return (
      <section className={PAGE}>
        {heading}
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void expiry.refetch(); void foods.refetch(); }}>{t("retry")}</Button>
      </section>
    );
  }
  if (expiry.data === undefined || (productIds.length > 0 && foods.data === undefined)) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
      </section>
    );
  }
  const today = expiry.data.today;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const number = new Intl.NumberFormat(locale);
  // A package whose date type is unknown has no status to show; it is left out of this list and stays visible in the stock view.
  const groups = ORDER.map((status) => ({ status, items: expiry.data.items.filter((item) => item.status === status && names.has(item.package.product_id)) }));
  const total = groups.reduce((count, group) => count + group.items.length, 0);
  return (
    <section className={PAGE}>
      {heading}
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t("expiring_window_label")}>
        {WINDOWS.map((value) => (
          <Button key={value} type="button" size="sm" variant={days === value ? "default" : "outline"} aria-pressed={days === value} onClick={() => { setDays(value); }}>
            {t("expiring_window", { days: value })}
          </Button>
        ))}
      </div>
      {total === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("expiring_empty_title")}</EmptyTitle>
            <EmptyDescription>{t("expiring_empty_body", { days })}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      {groups.map((group) =>
        group.items.length === 0 ? null : (
          <section key={group.status} className="flex flex-col gap-1">
            <h2 className="flex items-center gap-2 text-base font-medium">
              <span className={TEXT_TONE[group.status]}>{statusText(t, group.status)}</span>
              <Badge variant="secondary" className="tabular-nums">{number.format(group.items.length)}</Badge>
            </h2>
            <ul className="divide-y rounded-lg border">
              {group.items.map((item) => {
                const food = names.get(item.package.product_id);
                return (
                  <li key={item.package.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{food?.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {item.package.date === null ? null : formatDate(item.package.date, locale)}
                        {item.package.frozen ? ` · ${t("package_frozen")}` : ""}
                      </p>
                    </div>
                    <div className="text-end text-sm tabular-nums">
                      <p>{food === undefined ? null : formatAmount(item.package.remaining, food.measure, locale)}</p>
                      <p className={TEXT_TONE[group.status]}>{relative.format(item.days_left, "day")}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ),
      )}
      <p className="text-xs text-muted-foreground">{t("expiring_today", { date: formatDate(today, locale) })}</p>
    </section>
  );
}
