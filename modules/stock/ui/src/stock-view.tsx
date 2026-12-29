"use client";
// The stock view (D13): what the household has, as one dense table grouped by category at the level the person chooses, with a
// search box and status filters. It reads and changes stock only through the API the shell provides (`StockApiProvider`), and
// takes its language as a prop.
import { FoldVertical, PackageOpen, Plus, ScanBarcode, Search, SearchX, TriangleAlert, UnfoldVertical } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@gramstock/ui/components/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@gramstock/ui/components/empty";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { AddPackagesDialog } from "./add-packages.tsx";
import { useMediaQuery } from "@gramstock/ui/hooks/use-media-query";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";
import { useProductName } from "./product-name.ts";
import { buildRows, passes, sortRows, topLevel, type Filter, type Product, type Row, type Sort, type SortBy, type Status } from "./stock-model.ts";
import { useStockActions, useStockData } from "./stock-data.ts";
import { EDITOR_ATTRIBUTE } from "./package-editors.tsx";
import { DetailsBody, DetailsHeader, detailsSummary, detailsTitle, type DetailsProps } from "./stock-details.tsx";
import { DOT } from "./stock-display.ts";
import { StockTable } from "./stock-table.tsx";
import { useStoredLevel } from "./use-stored-level.ts";

const PAGE = "flex min-w-0 flex-1 flex-col gap-5 p-4 md:p-6";
/** From this width the details sit in a panel beside the list; below it they open over it. */
const WIDE = "(min-width: 1024px)";

const FILTERS: readonly Filter[] = ["all", "expiring_soon", "overdue", "expired"];

/** What the details show: a category's row, a product, or a product reached from a category. */
interface Selection {
  readonly category: FoodId | null;
  readonly product: FoodId | null;
}

/** `filter` is the one the address asks for, as Home's lines do: the view then opens product by product, so what it links to is listed. */
export function StockView(props: { locale: Locale; filter?: string | undefined }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const [search, setSearch] = useState("");
  const asked = FILTERS.find((each) => each === props.filter);
  const [filter, setFilter] = useState<Filter>(asked ?? "all");
  const [sort, setSort] = useState<Sort>({ by: "date", ascending: true });
  // 0 is a row per product, 1 the categories products are directly in, and each step above that their parents.
  const [storedLevel, storeLevel] = useStoredLevel();
  // Opened by a link, the level is the link's until the person changes it; the one remembered stays as it was.
  const [linked, setLinked] = useState(asked === undefined ? null : 0);
  const chosenLevel = linked ?? storedLevel;
  const setLevel = (next: number) => {
    setLinked(null);
    storeLevel(next);
  };
  const [selection, setSelection] = useState<Selection | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const wide = useMediaQuery(WIDE);

  const nameOf = useProductName(locale);
  const { items, tree, statuses, today, loading, failed, empty: none } = useStockData();
  const { actions, done, actionError, refresh, reset } = useStockActions(t);
  const top = useMemo(() => topLevel(items, tree), [items, tree]);
  const level = Math.min(chosenLevel, top);
  const byProduct = level === 0;
  const { rows, countedTwice } = useMemo(() => buildRows(items, level, tree, statuses), [items, level, tree, statuses]);
  // Rows are sorted and searched by the name they show.
  const named = useMemo(() => rows.map((row) => (row.categoryId === null && !byProduct ? { ...row, name: productNameOf(row, nameOf) } : row)), [rows, byProduct, nameOf]);

  const added = async (name: string, count: number) => {
    await refresh();
    setAdding(false);
    setNotice(t("added", { name, count }));
  };
  const select = (next: Selection | null) => {
    setSelection(next);
    setNotice(null);
    reset();
  };
  const startAdding = () => {
    setNotice(null);
    setAdding(true);
  };
  const addDialog = adding ? <AddPackagesDialog t={t} locale={locale} onClose={() => { setAdding(false); }} onAdded={added} /> : null;
  const header = (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <Button type="button" className="max-md:h-11 max-md:px-4" onClick={startAdding}>
        <Plus aria-hidden="true" />
        {t("add_button")}
      </Button>
    </header>
  );

  const empty = !loading && failed.length === 0 && none;
  const listing = !loading && failed.length === 0 && !empty;

  const shown = sortRows(named.filter((row) => passes(row, search, filter)), sort, locale);
  // What is chosen, as far as it still has packages: using up the last one closes its details.
  const category = selection?.category == null ? null : (rows.find((row) => row.categoryId === selection.category) ?? null);
  const product = selection?.product == null ? null : (items.find((item) => item.id === selection.product) ?? null);
  const showing = listing && (product !== null || category !== null);
  const error = actionError === null ? null : (
    <Alert variant="destructive">
      <AlertDescription>{actionError}</AlertDescription>
    </Alert>
  );
  const details: DetailsProps = {
    t,
    locale,
    today,
    statuses,
    categoryNames: tree.names,
    actions,
    byProduct,
    nameOf,
    category,
    product,
    onChooseProduct: (id) => { select({ category: selection?.category ?? null, product: id }); },
    onBack: () => { select({ category: selection?.category ?? null, product: null }); },
    done,
    error,
  };
  const title = showing ? detailsTitle(details) : "";

  // One tree for every state, so the Add button and its dialog stay as they are while the list loads or changes.
  let body: ReactNode;
  if (failed.length > 0) {
    body = (
      <Alert variant="destructive" className="flex items-center gap-3">
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        <AlertDescription className="flex-1">
          <p className="font-medium">{t("load_failed")}</p>
          <p>{t("load_failed_body")}</p>
        </AlertDescription>
        <Button type="button" variant="outline" className="max-md:h-11" onClick={() => { for (const query of failed) { void query.refetch(); } }}>{t("retry")}</Button>
      </Alert>
    );
  } else if (loading) {
    body = (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-8 w-72 max-md:w-full" />
        {Array.from({ length: 10 }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
      </div>
    );
  } else if (empty) {
    body = (
      <>
        {notice === null ? null : <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
        <Empty className="flex-none border border-dashed py-24">
          <EmptyHeader>
            <EmptyMedia variant="icon"><PackageOpen aria-hidden="true" /></EmptyMedia>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_body")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row flex-wrap justify-center">
            <Button asChild className="max-md:h-11">
              <a href="/scan">
                <ScanBarcode aria-hidden="true" />
                {t("start_scanning")}
              </a>
            </Button>
            <Button type="button" variant="outline" className="max-md:h-11" onClick={startAdding}>{t("add_by_hand")}</Button>
          </EmptyContent>
        </Empty>
      </>
    );
  } else {
    body = (
      <>
        {/* What was done stays in sight when the details that said it have closed. */}
        {notice === null && (showing || done === null) ? null : <p role="status" className="text-sm text-muted-foreground">{notice ?? done}</p>}
        {showing ? null : error}
        <Toolbar
          t={t}
          locale={locale}
          search={search}
          onSearch={setSearch}
          filter={filter}
          onFilter={setFilter}
          rows={named}
          level={level}
          top={top}
          onLevel={(next) => { setLevel(next); select(null); }}
        />
        {shown.length === 0 ? (
          <Empty className="flex-none border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon"><SearchX aria-hidden="true" /></EmptyMedia>
              <EmptyTitle>{t("no_matches_title")}</EmptyTitle>
              <EmptyDescription>{t("no_matches_body")}</EmptyDescription>
            </EmptyHeader>
            <Button type="button" variant="outline" className="max-md:h-11" onClick={() => { setSearch(""); setFilter("all"); }}>{t("clear_filters")}</Button>
          </Empty>
        ) : (
          <div className="flex flex-col gap-2">
            <StockTable
              t={t}
              locale={locale}
              today={details.today}
              rows={shown}
              byProduct={byProduct}
              sort={sort}
              onSort={(by: SortBy) => { setSort((before) => ({ by, ascending: before.by === by ? !before.ascending : true })); }}
              selected={selection?.category ?? selection?.product ?? null}
              onSelect={(row) => { select(row.categoryId === null ? { category: null, product: row.items[0]?.id ?? null } : { category: row.categoryId, product: null }); }}
            />
            {countedTwice ? <p className="text-sm text-muted-foreground">{t("counted_twice")}</p> : null}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-1 items-start">
      <section className={PAGE}>
        {header}
        {body}
        {addDialog}
      </section>
      {wide && showing ? (
        <aside className="sticky top-0 flex h-dvh w-[25rem] shrink-0 flex-col overflow-y-auto border-s bg-background text-sm" aria-label={title}>
          <DetailsHeader {...details} title={<h2 className="text-base font-medium"><bdi>{title}</bdi></h2>} description={<p className="text-muted-foreground">{detailsSummary(details)}</p>} onClose={() => { select(null); }} />
          <DetailsBody {...details} />
        </aside>
      ) : null}
      {!wide && showing ? (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) { select(null); } }}>
          {/* Focus goes to the sheet itself, so opening it doesn't mark its first row as if the person had moved there. */}
          <DialogContent onOpenAutoFocus={focusItself} onEscapeKeyDown={keepForEditor} closeLabel={t("details_close")} className="top-0 start-auto end-0 flex h-dvh max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-y-auto rounded-none p-0 sm:max-w-full md:max-w-[25rem] rtl:translate-x-0">
            <DetailsHeader {...details} title={<DialogTitle className="pe-8"><bdi>{title}</bdi></DialogTitle>} description={<DialogDescription>{detailsSummary(details)}</DialogDescription>} onClose={null} />
            <DetailsBody {...details} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** Escape in a package editor cancels the edit, not the sheet. */
function keepForEditor(event: KeyboardEvent) {
  if (event.target instanceof Element && event.target.closest(`[${EDITOR_ATTRIBUTE}]`) !== null) {
    event.preventDefault();
  }
}

function focusItself(event: Event) {
  event.preventDefault();
  if (event.target instanceof HTMLElement) {
    event.target.focus();
  }
}

/** A product's row among categories stands for something you buy, so it is named with its size and brand. */
function productNameOf(row: Row, nameOf: (product: Product) => string): string {
  const product = row.items[0]?.product;
  return product === undefined ? row.name : nameOf(product);
}

interface ToolbarProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly filter: Filter;
  readonly onFilter: (value: Filter) => void;
  readonly rows: readonly Row[];
  readonly level: number;
  readonly top: number;
  readonly onLevel: (level: number) => void;
}

function Toolbar(props: ToolbarProps) {
  const { t, rows } = props;
  const number = new Intl.NumberFormat(props.locale);
  const count = (status: Status) => rows.filter((row) => row.facts.status === status).length;
  const choices: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: t("filter_all"), count: rows.length },
    { value: "expiring_soon", label: t("filter_expiring_soon"), count: count("expiring_soon") },
    { value: "overdue", label: t("filter_overdue"), count: count("overdue") },
    { value: "expired", label: t("filter_expired"), count: count("expired") },
  ];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-44 flex-1 max-md:w-full max-md:flex-none md:max-w-80">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" className="ps-8 max-md:h-11" value={props.search} aria-label={t("search_label")} placeholder={t("search_placeholder")} onChange={(event) => { props.onSearch(event.target.value); }} />
      </div>
      <div role="group" aria-label={t("level_group")} className="flex max-md:w-full">
        <Button type="button" variant="outline" className="rounded-e-none max-md:h-11 max-md:px-4" disabled={props.level >= props.top} onClick={() => { props.onLevel(props.level + 1); }}>
          <FoldVertical aria-hidden="true" />
          {t("level_broader")}
        </Button>
        <Button type="button" variant="outline" className="-ms-px rounded-s-none max-md:h-11 max-md:px-4" disabled={props.level <= 0} onClick={() => { props.onLevel(props.level - 1); }}>
          <UnfoldVertical aria-hidden="true" />
          {t("level_detail")}
        </Button>
      </div>
      <div role="group" aria-label={t("filter_group")} className="flex gap-1.5 max-md:-mx-4 max-md:w-screen max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none] md:w-full">
        {choices.map((choice) => (
          <Button key={choice.value} type="button" variant={props.filter === choice.value ? "default" : "outline"} className="max-md:h-11" aria-pressed={props.filter === choice.value} onClick={() => { props.onFilter(choice.value); }}>
            {choice.value === "all" ? null : <span aria-hidden="true" className={`size-2 rounded-full ${DOT[choice.value]}`} />}
            {choice.label}
            <span className="tabular-nums opacity-70">{number.format(choice.count)}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
