"use client";
// The stock view (D13): what the household has, as dense tables (a not-frozen and a frozen section) with a row per food,
// a search box and status filters, so hundreds of foods stay quick to scan. It reads and changes stock only through the API
// the shell provides (`StockApiProvider`), and takes its language as a prop.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { MovementId, newId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";
import { buildRows, passes, sortRows, type Filter, type Product, type SortBy, type Status, type StockRow } from "./stock-model.ts";
import { StockTable, type Actions } from "./stock-table.tsx";

/** The page's column: the full width of a phone, and wide enough on a desktop for the table to breathe. */
const PAGE = "mx-auto flex w-full max-w-4xl flex-col gap-4 p-2 sm:p-4";

export function StockView(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("name");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const packages = useQuery(api.stock.listPackages.queryOptions({ input: {} }));
  const expiry = useQuery(api.stock.expiryList.queryOptions({ input: { within_days: 7 } }));
  // One call for every food's name and measure, however many there are.
  const productIds = useMemo(() => [...new Set((packages.data ?? []).map((row) => row.product_id))].sort(), [packages.data]);
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids: productIds }, enabled: productIds.length > 0 }));

  const products = useMemo(() => {
    const map = new Map<FoodId, Product>();
    for (const view of foods.data ?? []) {
      if (view.kind === "product") {
        map.set(view.food.id, { name: view.food.name, measure: view.food.measure });
      }
    }
    return map;
  }, [foods.data]);

  const statuses = useMemo(() => {
    const map = new Map<PackageId, Status | null>();
    for (const item of expiry.data?.items ?? []) {
      map.set(item.package.id, item.status === "unknown_type" ? null : item.status);
    }
    return map;
  }, [expiry.data]);

  const allRows = useMemo(
    () => ({ fresh: buildRows(packages.data ?? [], products, statuses, false), frozen: buildRows(packages.data ?? [], products, statuses, true) }),
    [packages.data, products, statuses],
  );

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

  const toggle = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  };

  if (packages.isError || foods.isError) {
    return (
      <section className={PAGE}>
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void packages.refetch(); void foods.refetch(); }}>{t("retry")}</Button>
      </section>
    );
  }
  if (packages.data === undefined || (productIds.length > 0 && foods.data === undefined)) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 12 }, (_, index) => <Skeleton key={index} className="h-8 w-full" />)}
      </section>
    );
  }
  if (packages.data.length === 0) {
    return (
      <section className={PAGE}>
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_body")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </section>
    );
  }

  const shown = (rows: readonly StockRow[]) => sortRows(rows.filter((row) => passes(row, search, filter)), sortBy, locale);
  const fresh = shown(allRows.fresh);
  const frozen = shown(allRows.frozen);
  const counts = countByStatus([...allRows.fresh, ...allRows.frozen]);
  const table = { t, locale, today: expiry.data?.today ?? null, statuses, actions, sortBy, onSort: setSortBy, expanded, onToggle: toggle };
  return (
    <section className={PAGE}>
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <Toolbar t={t} locale={locale} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} counts={counts} />
      {actionError === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}
      {fresh.length === 0 && frozen.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("no_matches_title")}</EmptyTitle>
            <EmptyDescription>{t("no_matches_body")}</EmptyDescription>
          </EmptyHeader>
          <Button type="button" variant="outline" onClick={() => { setSearch(""); setFilter("all"); }}>{t("clear_filters")}</Button>
        </Empty>
      ) : null}
      <Section title={t("section_not_frozen")} rows={fresh} {...table} />
      <Section title={t("section_frozen")} rows={frozen} {...table} />
    </section>
  );
}

function countByStatus(rows: readonly StockRow[]): Record<Status, number> {
  const counts: Record<Status, number> = { expired: 0, overdue: 0, expiring_soon: 0 };
  for (const row of rows) {
    if (row.status !== null) {
      counts[row.status] += 1;
    }
  }
  return counts;
}

function Toolbar(props: { t: StockMessages; locale: Locale; search: string; onSearch: (value: string) => void; filter: Filter; onFilter: (value: Filter) => void; counts: Record<Status, number> }) {
  const { t } = props;
  const number = new Intl.NumberFormat(props.locale);
  const choices: { value: Filter; label: string; count: number | null }[] = [
    { value: "all", label: t("filter_all"), count: null },
    { value: "expiring_soon", label: t("filter_expiring_soon"), count: props.counts.expiring_soon },
    { value: "overdue", label: t("filter_overdue"), count: props.counts.overdue },
    { value: "expired", label: t("filter_expired"), count: props.counts.expired },
  ];
  return (
    <div className="sticky top-0 z-10 flex flex-col gap-2 bg-background py-2">
      <Input type="search" value={props.search} aria-label={t("search_label")} placeholder={t("search_placeholder")} onChange={(event) => { props.onSearch(event.target.value); }} />
      <div className="flex flex-wrap gap-1">
        {choices.map((choice) => (
          <Button key={choice.value} type="button" size="sm" variant={props.filter === choice.value ? "default" : "outline"} aria-pressed={props.filter === choice.value} onClick={() => { props.onFilter(choice.value); }}>
            {choice.label}
            {choice.count === null ? null : <span className="tabular-nums opacity-70">{number.format(choice.count)}</span>}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Section(props: { title: string; rows: readonly StockRow[]; locale: Locale; t: StockMessages; today: string | null; statuses: ReadonlyMap<PackageId, Status | null>; actions: Actions; sortBy: SortBy; onSort: (by: SortBy) => void; expanded: ReadonlySet<string>; onToggle: (key: string) => void }) {
  if (props.rows.length === 0) {
    return null;
  }
  return (
    <section className="flex flex-col gap-1">
      <h2 className="flex items-center gap-2 text-base font-medium">
        {props.title}
        <Badge variant="secondary" className="tabular-nums">{new Intl.NumberFormat(props.locale).format(props.rows.length)}</Badge>
      </h2>
      <StockTable {...props} />
    </section>
  );
}
