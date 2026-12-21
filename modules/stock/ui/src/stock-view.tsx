"use client";
// The stock view (D13): what the household has, in a not-frozen and a frozen section, grouped by product, with each
// package's amount, sealed or opened mark, date and overdue/expired badge, and its actions (open, freeze or thaw, used up, binned).
// It reads and changes stock only through the API the shell provides (`StockApiProvider`), and takes its language as a prop.
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { MovementId } from "@gramstock/shared/ids";
import { newId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@gramstock/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Separator } from "@gramstock/ui/components/separator";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { formatAmount, formatDate } from "./format.ts";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";

/** One package as the stock API sends it. */
interface PackageRow {
  readonly id: PackageId;
  readonly product_id: FoodId;
  readonly size: number;
  readonly remaining: number;
  readonly opened_at: string | null;
  readonly frozen: boolean;
  readonly date: string | null;
}

type Badge = "overdue" | "expired" | "expiring_soon" | null;
type DateType = "best_before" | "use_by" | "none" | null;

interface Product {
  readonly name: string;
  readonly measure: Measure;
  readonly dateType: DateType;
}

interface Group {
  readonly productId: FoodId;
  readonly product: Product;
  readonly packages: readonly PackageRow[];
}

/** Sums amounts of up to three decimals without floating-point crumbs. */
function sum(values: readonly number[]): number {
  return Math.round(values.reduce((total, value) => total + value * 1000, 0)) / 1000;
}

function groupsOf(packages: readonly PackageRow[], products: ReadonlyMap<FoodId, Product>, locale: Locale): Group[] {
  const byProduct = new Map<FoodId, PackageRow[]>();
  for (const row of packages) {
    byProduct.set(row.product_id, [...(byProduct.get(row.product_id) ?? []), row]);
  }
  const collator = new Intl.Collator(locale);
  const groups: Group[] = [];
  for (const [productId, rows] of byProduct) {
    const product = products.get(productId);
    if (product !== undefined) {
      groups.push({ productId, product, packages: rows });
    }
  }
  return groups.sort((a, b) => collator.compare(a.product.name, b.product.name));
}

export function StockView(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const packages = useQuery(api.stock.listPackages.queryOptions({ input: {} }));
  const expiry = useQuery(api.stock.expiryList.queryOptions({ input: { within_days: 7 } }));
  const productIds = useMemo(() => [...new Set((packages.data ?? []).map((row) => row.product_id))], [packages.data]);
  const foods = useQueries({ queries: productIds.map((id) => api.catalog.getFood.queryOptions({ input: { id } })) });
  const shelfLives = useQueries({ queries: productIds.map((id) => api.stock.effectiveShelfLife.queryOptions({ input: { food_id: id } })) });

  const products = useMemo(() => {
    const map = new Map<FoodId, Product>();
    productIds.forEach((id, index) => {
      const food = foods[index]?.data;
      const shelfLife = shelfLives[index]?.data;
      if (food !== undefined && food.kind === "product") {
        const type = shelfLife?.date_type;
        const dateType = type !== undefined && "value" in type ? type.value : null;
        map.set(id, { name: food.food.name, measure: food.food.measure, dateType });
      }
    });
    return map;
  }, [productIds, foods, shelfLives]);

  const badges = useMemo(() => {
    const map = new Map<PackageId, Badge>();
    for (const item of expiry.data?.items ?? []) {
      map.set(item.package.id, item.status === "unknown_type" ? null : item.status);
    }
    return map;
  }, [expiry.data]);

  const refresh = async () => {
    setActionError(null);
    await Promise.all([queryClient.invalidateQueries({ queryKey: api.stock.listPackages.key() }), queryClient.invalidateQueries({ queryKey: api.stock.expiryList.key() })]);
  };
  const onError = (error: unknown) => {
    setActionError(errorMessage(t, error));
  };
  const open = useMutation(api.stock.openPackage.mutationOptions({ onSuccess: refresh, onError }));
  const freeze = useMutation(api.stock.freezePackage.mutationOptions({ onSuccess: refresh, onError }));
  const thaw = useMutation(api.stock.thawPackage.mutationOptions({ onSuccess: refresh, onError }));
  const remove = useMutation(api.stock.removePackage.mutationOptions({ onSuccess: refresh, onError }));
  const busy = open.isPending || freeze.isPending || thaw.isPending || remove.isPending;

  const actions: Actions = {
    busy,
    open: (id) => { open.mutate({ movement_id: newId(MovementId), package_id: id }); },
    freeze: (id) => { freeze.mutate({ movement_id: newId(MovementId), package_id: id }); },
    thaw: (id) => { thaw.mutate({ movement_id: newId(MovementId), package_id: id }); },
    usedUp: (id) => { remove.mutate({ movement_id: newId(MovementId), package_id: id, removed_as: "used_up" }); },
    binned: (id) => { remove.mutate({ movement_id: newId(MovementId), package_id: id, removed_as: "binned" }); },
  };

  if (packages.isError) {
    return (
      <section className={PAGE}>
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className={TOUCH} onClick={() => { void packages.refetch(); }}>{t("retry")}</Button>
      </section>
    );
  }
  if (packages.data === undefined) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </section>
    );
  }
  if (packages.data.length === 0) {
    return (
      <section className={PAGE}>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_body")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </section>
    );
  }

  const notFrozen = groupsOf(packages.data.filter((row) => !row.frozen), products, locale);
  const frozen = groupsOf(packages.data.filter((row) => row.frozen), products, locale);
  return (
    <section className={PAGE}>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {actionError === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}
      <Section title={t("section_not_frozen")} groups={notFrozen} badges={badges} actions={actions} t={t} locale={locale} />
      <Section title={t("section_frozen")} groups={frozen} badges={badges} actions={actions} t={t} locale={locale} />
    </section>
  );
}

/** The page's column, narrow enough for a phone and centred on a wide screen. */
const PAGE = "mx-auto flex w-full max-w-2xl flex-col gap-6 p-4";
/** Buttons big enough to hit with a thumb. */
const TOUCH = "h-11 px-4";

interface Actions {
  readonly busy: boolean;
  readonly open: (id: PackageId) => void;
  readonly freeze: (id: PackageId) => void;
  readonly thaw: (id: PackageId) => void;
  readonly usedUp: (id: PackageId) => void;
  readonly binned: (id: PackageId) => void;
}

interface Common {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly badges: ReadonlyMap<PackageId, Badge>;
  readonly actions: Actions;
}

function Section(props: Common & { title: string; groups: readonly Group[] }) {
  if (props.groups.length === 0) {
    return null;
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-medium">{props.title}</h2>
      <ul className="flex flex-col gap-3">
        {props.groups.map((group) => (
          <li key={group.productId}>
            <ProductGroup {...props} group={group} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProductGroup(props: Common & { group: Group }) {
  const { group, t, locale } = props;
  const { measure, name } = group.product;
  const counted = group.packages.filter((row) => row.remaining > 0);
  const total = sum(counted.map((row) => row.remaining));
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h3>{name}</h3>
        </CardTitle>
        <CardDescription>
          {counted.length === 0
            ? t("all_probably_empty", { count: group.packages.length })
            : t("product_summary", { amount: formatAmount(total, measure, locale), count: counted.length })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul>
          {group.packages.map((row, index) => (
            <li key={row.id}>
              {index === 0 ? null : <Separator />}
              <PackageLine {...props} row={row} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function PackageLine(props: Common & { group: Group; row: PackageRow }) {
  const { row, group, t, locale, actions } = props;
  const { measure, name, dateType } = group.product;
  const badge = props.badges.get(row.id) ?? null;
  const amount = row.remaining === row.size ? formatAmount(row.size, measure, locale) : t("package_remaining", { remaining: formatAmount(row.remaining, measure, locale), size: formatAmount(row.size, measure, locale) });
  return (
    <div className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{amount}</span>
        <Badge variant="secondary">{row.opened_at === null ? t("package_sealed") : t("package_opened")}</Badge>
        {row.remaining === 0 ? <Badge variant="outline">{t("package_probably_empty")}</Badge> : null}
        {badge === null ? null : <Badge variant={badge === "expired" ? "destructive" : "outline"} className={badgeClass(badge)}>{badgeText(t, badge)}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">{dateText(t, row.date, dateType, locale)}</p>
      <div className="flex flex-wrap gap-2">
        {row.opened_at === null ? <Button type="button" variant="outline" className={TOUCH} disabled={actions.busy} aria-label={t("action_label_open", { name })} onClick={() => { actions.open(row.id); }}>{t("action_open")}</Button> : null}
        {row.frozen ? (
          <Button type="button" variant="outline" className={TOUCH} disabled={actions.busy} aria-label={t("action_label_thaw", { name })} onClick={() => { actions.thaw(row.id); }}>{t("action_thaw")}</Button>
        ) : (
          <Button type="button" variant="outline" className={TOUCH} disabled={actions.busy} aria-label={t("action_label_freeze", { name })} onClick={() => { actions.freeze(row.id); }}>{t("action_freeze")}</Button>
        )}
        <Button type="button" variant="outline" className={TOUCH} disabled={actions.busy} aria-label={t("action_label_used_up", { name })} onClick={() => { actions.usedUp(row.id); }}>{t("action_used_up")}</Button>
        <Button type="button" variant="ghost" className={TOUCH} disabled={actions.busy} aria-label={t("action_label_binned", { name })} onClick={() => { actions.binned(row.id); }}>{t("action_binned")}</Button>
      </div>
    </div>
  );
}

/** Overdue and expiring soon are warnings, not errors: amber and yellow borders; expired is the destructive badge. */
function badgeClass(badge: "overdue" | "expired" | "expiring_soon"): string {
  switch (badge) {
    case "overdue":
      return "border-amber-500 text-amber-700 dark:text-amber-400";
    case "expiring_soon":
      return "border-yellow-500 text-yellow-700 dark:text-yellow-400";
    case "expired":
      return "";
  }
}

function dateText(t: StockMessages, date: string | null, dateType: DateType, locale: Locale): string {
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

function badgeText(t: StockMessages, badge: "overdue" | "expired" | "expiring_soon"): string {
  switch (badge) {
    case "overdue":
      return t("badge_overdue");
    case "expired":
      return t("badge_expired");
    case "expiring_soon":
      return t("badge_expiring_soon");
  }
}
