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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { AddPackagesDialog } from "./add-packages.tsx";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";
import { buildRows, passes, sortRows, type Filter, type Product, type SortBy, type Status, type StockRow } from "./stock-model.ts";
import { FoodDetails } from "./stock-details.tsx";
import type { Actions } from "./stock-display.ts";
import { StockTable } from "./stock-table.tsx";
import { useMediaQuery } from "./use-media-query.ts";

/** The page's column: the full width of a phone, and wide enough on a desktop for the list and the panel side by side. */
const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-2 sm:p-4";
/** From this width the details sit in a panel beside the list; below it they open in a modal. */
const WIDE = "(min-width: 1024px)";

export function StockView(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("name");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const wide = useMediaQuery(WIDE);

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
  const added = async (name: string, count: number) => {
    await refresh();
    setAdding(false);
    setNotice(t("added", { name, count }));
  };
  const addDialog = adding ? <AddPackagesDialog t={t} locale={locale} onClose={() => { setAdding(false); }} onAdded={added} /> : null;
  const header = (
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <div className="flex items-center gap-3">
        <a href="/foods/new" className="text-sm underline">{t("new_food_link")}</a>
        <a href="/settings" className="text-sm underline">{t("settings_link")}</a>
        <Button type="button" className="h-11 px-4" onClick={() => { setNotice(null); setAdding(true); }}>{t("add_button")}</Button>
      </div>
    </div>
  );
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
        {header}
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_body")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
        {addDialog}
      </section>
    );
  }

  const shown = (rows: readonly StockRow[]) => sortRows(rows.filter((row) => passes(row, search, filter)), sortBy, locale);
  const fresh = shown(allRows.fresh);
  const frozen = shown(allRows.frozen);
  const counts = countByStatus([...allRows.fresh, ...allRows.frozen]);
  const table = { t, locale, today: expiry.data?.today ?? null, sortBy, onSort: setSortBy, selected, onSelect: setSelected };
  // The selected food, if it still has packages (using up the last one closes its details).
  const chosen = [...allRows.fresh, ...allRows.frozen].find((row) => row.key === selected);
  const chosenFood = chosen === undefined ? undefined : { row: chosen, packages: packages.data.filter((pack) => pack.product_id === chosen.productId) };
  const details = chosenFood === undefined ? null : (
    <FoodDetails t={t} locale={locale} today={table.today} foodId={chosenFood.row.productId} product={chosenFood.row.product} packages={chosenFood.packages} statuses={statuses} actions={actions} />
  );
  return (
    <section className={PAGE}>
      {header}
      {notice === null ? null : <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      <Toolbar t={t} locale={locale} search={search} onSearch={setSearch} filter={filter} onFilter={setFilter} counts={counts} />
      {actionError === null || (!wide && chosenFood !== undefined) ? null : (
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
      <div className={wide && chosenFood !== undefined ? "grid grid-cols-[minmax(0,1fr)_24rem] items-start gap-6" : ""}>
        <div className="flex flex-col gap-4">
          <Section title={t("section_not_frozen")} rows={fresh} {...table} />
          <Section title={t("section_frozen")} rows={frozen} {...table} />
        </div>
        {wide && chosenFood !== undefined ? (
          <aside className="sticky top-28 flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-y-auto rounded-lg border p-4" aria-label={chosenFood.row.product.name}>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-semibold">{chosenFood.row.product.name}</h2>
              <Button type="button" variant="ghost" size="sm" onClick={() => { setSelected(null); }}>{t("details_close")}</Button>
            </div>
            {details}
          </aside>
        ) : null}
      </div>
      {!wide && chosenFood !== undefined ? (
        <Dialog open onOpenChange={(open) => { if (!open) { setSelected(null); } }}>
          <DialogContent closeLabel={t("details_close")} className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{chosenFood.row.product.name}</DialogTitle>
              <DialogDescription>{t("details_description", { name: chosenFood.row.product.name })}</DialogDescription>
            </DialogHeader>
            {actionError === null ? null : (
              <Alert variant="destructive">
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            )}
            {details}
          </DialogContent>
        </Dialog>
      ) : null}
      {addDialog}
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
    <div className="sticky top-11 z-10 flex flex-col gap-2 bg-background py-2">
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

function Section(props: { title: string; rows: readonly StockRow[]; locale: Locale; t: StockMessages; today: string | null; sortBy: SortBy; onSort: (by: SortBy) => void; selected: string | null; onSelect: (key: string) => void }) {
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
