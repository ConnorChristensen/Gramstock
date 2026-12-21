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
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { formatAmount, formatDate } from "./format.ts";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";
import "./stock-view.css";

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
      <section className="stock-view" role="alert">
        <p>{t("load_failed")}</p>
        <button type="button" onClick={() => { void packages.refetch(); }}>{t("retry")}</button>
      </section>
    );
  }
  if (packages.data === undefined) {
    return <p className="stock-view" role="status">{t("loading")}</p>;
  }
  if (packages.data.length === 0) {
    return (
      <section className="stock-view stock-empty">
        <h1>{t("title")}</h1>
        <h2>{t("empty_title")}</h2>
        <p>{t("empty_body")}</p>
      </section>
    );
  }

  const notFrozen = groupsOf(packages.data.filter((row) => !row.frozen), products, locale);
  const frozen = groupsOf(packages.data.filter((row) => row.frozen), products, locale);
  return (
    <section className="stock-view">
      <h1>{t("title")}</h1>
      {actionError === null ? null : <p className="stock-error" role="alert">{actionError}</p>}
      <Section title={t("section_not_frozen")} groups={notFrozen} badges={badges} actions={actions} t={t} locale={locale} />
      <Section title={t("section_frozen")} groups={frozen} badges={badges} actions={actions} t={t} locale={locale} />
    </section>
  );
}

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
    <section className="stock-section">
      <h2>{props.title}</h2>
      <ul>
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
    <article className="stock-product">
      <h3>{name}</h3>
      <p className="stock-total">
        {counted.length === 0
          ? t("all_probably_empty", { count: group.packages.length })
          : t("product_summary", { amount: formatAmount(total, measure, locale), count: counted.length })}
      </p>
      <ul className="stock-packages">
        {group.packages.map((row) => (
          <li key={row.id}>
            <PackageLine {...props} row={row} />
          </li>
        ))}
      </ul>
    </article>
  );
}

function PackageLine(props: Common & { group: Group; row: PackageRow }) {
  const { row, group, t, locale, actions } = props;
  const { measure, name, dateType } = group.product;
  const badge = props.badges.get(row.id) ?? null;
  const amount = row.remaining === row.size ? formatAmount(row.size, measure, locale) : t("package_remaining", { remaining: formatAmount(row.remaining, measure, locale), size: formatAmount(row.size, measure, locale) });
  return (
    <div className="stock-package">
      <p className="stock-package-facts">
        <span className="stock-amount">{amount}</span>
        <span className="stock-mark">{row.opened_at === null ? t("package_sealed") : t("package_opened")}</span>
        {row.remaining === 0 ? <span className="stock-mark">{t("package_probably_empty")}</span> : null}
        <span className="stock-date">{dateText(t, row.date, dateType, locale)}</span>
        {badge === null ? null : <span className={`stock-badge stock-badge-${badge}`}>{badgeText(t, badge)}</span>}
      </p>
      <p className="stock-actions">
        {row.opened_at === null ? <button type="button" disabled={actions.busy} aria-label={t("action_label_open", { name })} onClick={() => { actions.open(row.id); }}>{t("action_open")}</button> : null}
        {row.frozen ? (
          <button type="button" disabled={actions.busy} aria-label={t("action_label_thaw", { name })} onClick={() => { actions.thaw(row.id); }}>{t("action_thaw")}</button>
        ) : (
          <button type="button" disabled={actions.busy} aria-label={t("action_label_freeze", { name })} onClick={() => { actions.freeze(row.id); }}>{t("action_freeze")}</button>
        )}
        <button type="button" disabled={actions.busy} aria-label={t("action_label_used_up", { name })} onClick={() => { actions.usedUp(row.id); }}>{t("action_used_up")}</button>
        <button type="button" disabled={actions.busy} aria-label={t("action_label_binned", { name })} onClick={() => { actions.binned(row.id); }}>{t("action_binned")}</button>
      </p>
    </div>
  );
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
