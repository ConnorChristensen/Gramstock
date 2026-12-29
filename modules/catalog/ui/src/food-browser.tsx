"use client";
// Browsing the food list as a tree (B10): the top level (foods in no category) first, each category opening to what is inside it.
// A food in several categories appears under each, and every food says which categories it is in. Opening a food goes to its form.
// Typing in the search box replaces the tree with the foods that match, at any depth, by name, brand or a whole barcode.
// A person with nutrition on also sees which products lack a value, and can list just those (B11).
import { skipToken, useQuery } from "@tanstack/react-query";
import { ChevronRight, Search, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { Barcode } from "@gramstock/catalog-contract/records";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { foldText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@gramstock/ui/components/empty";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useCatalogApi } from "./api.tsx";
import { catalogMessages, type CatalogMessages, type Locale } from "./messages.ts";
import { useFoodName } from "./product-name.ts";

const PAGE = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-2 sm:p-4";

/** In place of a query that can't be asked (nutrition isn't installed): it never runs. */
const NOT_ASKED = ["nutrition", "not asked"];

/** B11: what each product lacks, for a person with nutrition on; `shown` is false for anyone else (A4). */
function useGaps() {
  const api = useCatalogApi().nutrition;
  const settings = useQuery({ queryKey: api?.getSettings.queryKey() ?? NOT_ASKED, queryFn: api === null ? skipToken : () => api.getSettings.call() });
  const shown = api !== null && settings.data?.tracking === true;
  const gaps = useQuery({ queryKey: api?.listGaps.queryKey() ?? NOT_ASKED, queryFn: api === null ? skipToken : () => api.listGaps.call(), enabled: shown });
  return {
    shown,
    missing: shown && gaps.data !== undefined ? new Map(gaps.data.gaps.map((gap) => [gap.food_id, gap.missing])) : null,
    unconfirmed: new Set(shown ? gaps.data?.unconfirmed : []),
    /** How many foods the Data gaps filter lists. */
    count: shown && gaps.data !== undefined ? new Set([...gaps.data.gaps.map((gap) => gap.food_id), ...gaps.data.unconfirmed]).size : undefined,
    failed: shown && gaps.isError && gaps.data === undefined,
    retry: () => { void gaps.refetch(); },
  };
}

/** One chip for a food, naming the first nutrient it lacks. */
function gapText(t: CatalogMessages, missing: readonly NutrientCode[]): string | null {
  const [first, ...more] = missing;
  if (first === undefined) {
    return null;
  }
  const nutrient = first === "carbohydrate" ? t("browse_gap_carbohydrate") : t(`nutrient_${first}`);
  return more.length === 0 ? t("browse_gap", { nutrient }) : t("browse_gap_more", { nutrient, count: more.length });
}

export function FoodBrowser(props: { locale: Locale }) {
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  const [search, setSearch] = useState("");
  const wanted = search.trim();
  const [onlyGaps, setOnlyGaps] = useState(false);
  const gaps = useGaps();
  const api = useCatalogApi();
  const foods = useQuery({ ...api.catalog.listFoods.queryOptions(), enabled: gaps.shown });
  const gapsOnly = onlyGaps && gaps.shown;
  return (
    <section className={PAGE}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("browse_title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {api.stock === null ? null : (
            <Button asChild variant="outline" className="h-11 px-4">
              <a href="/foods/shelf-lives">{t("life_list")}</a>
            </Button>
          )}
          <Button asChild variant="outline" className="h-11 px-4">
            <a href="/foods/new">{t("browse_new")}</a>
          </Button>
        </div>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" className="h-11 ps-8" value={search} aria-label={t("browse_search_label")} placeholder={t("browse_search_placeholder")} onChange={(event) => { setSearch(event.target.value); }} />
      </div>
      {gaps.shown ? (
        <div role="group" aria-label={t("browse_filters")} className="flex flex-wrap gap-2">
          <Filter label={t("browse_filter_all")} count={foods.data?.length} pressed={!gapsOnly} onPress={() => { setOnlyGaps(false); }} />
          <Filter label={t("browse_filter_gaps")} count={gaps.count} pressed={gapsOnly} onPress={() => { setOnlyGaps(true); }} />
        </div>
      ) : null}
      {gaps.failed ? (
        <div className="flex flex-col gap-2">
          <Alert variant="destructive">
            <AlertDescription>{t("nutrition_load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={gaps.retry}>{t("retry")}</Button>
        </div>
      ) : null}
      {gapsOnly && gaps.failed ? null : wanted === "" && !gapsOnly ? (
        <Level t={t} locale={props.locale} categoryId={null} depth={0} path={[]} />
      ) : (
        <Results t={t} locale={props.locale} wanted={wanted} onlyGaps={gapsOnly} onClear={() => { setSearch(""); }} />
      )}
    </section>
  );
}

function Filter(props: { label: string; count: number | undefined; pressed: boolean; onPress: () => void }) {
  return (
    <Button type="button" variant={props.pressed ? "default" : "outline"} className="h-11 gap-2 px-4" aria-pressed={props.pressed} onClick={props.onPress}>
      {props.label}
      {" "}
      {props.count === undefined ? null : <span className="opacity-70">{props.count}</span>}
    </Button>
  );
}

/** A flat list: the foods whose name or brand holds what was typed, and the product with that barcode; of the gaps only, when asked. */
function Results(props: { t: CatalogMessages; locale: Locale; wanted: string; onlyGaps: boolean; onClear: () => void }) {
  const { t } = props;
  const api = useCatalogApi();
  const foods = useQuery(api.catalog.listFoods.queryOptions());
  const barcode = Barcode.safeParse(props.wanted);
  const gaps = useGaps();
  const scanned = useQuery({ ...api.catalog.findByBarcode.queryOptions({ input: { barcode: barcode.data ?? "" } }), enabled: barcode.success });
  if (foods.isError || scanned.isError) {
    return (
      <div className="flex flex-col gap-2">
        <Alert variant="destructive">
          <AlertDescription>{t("browse_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void foods.refetch(); if (barcode.success) { void scanned.refetch(); } }}>{t("retry")}</Button>
      </div>
    );
  }
  if (foods.data === undefined || (props.onlyGaps && gaps.missing === null)) {
    return <Loading t={t} />;
  }
  const text = foldText(props.wanted);
  const byBarcode = scanned.data?.product.food.id;
  const among = props.onlyGaps ? foods.data.filter((view) => gaps.missing?.has(view.food.id) === true || gaps.unconfirmed.has(view.food.id)) : foods.data;
  const matches = among.filter((view) => view.food.id === byBarcode || [view.food.name, view.kind === "product" ? (view.product.brand ?? "") : ""].some((value) => foldText(value).includes(text)));
  // Any word may be a barcode, so the list waits for that answer only when nothing else matches.
  if (matches.length === 0 && barcode.success && scanned.data === undefined) {
    return <Loading t={t} />;
  }
  if (matches.length === 0 && props.wanted === "") {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyTitle>{t("browse_no_gaps")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }
  if (matches.length === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon"><SearchX aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>{t("browse_no_matches")}</EmptyTitle>
        </EmptyHeader>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.onClear}>{t("browse_clear_search")}</Button>
      </Empty>
    );
  }
  return (
    <ul className="divide-y rounded-lg border">
      {matches.map((food) => <Node key={food.food.id} t={t} locale={props.locale} food={food} depth={0} path={[]} />)}
    </ul>
  );
}

function Loading(props: { t: CatalogMessages }) {
  return (
    <div role="status" className="flex flex-col gap-1">
      <span className="sr-only">{props.t("browse_loading")}</span>
      {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-9 w-full" />)}
    </div>
  );
}

/** The foods directly inside one category, or at the top level. `path` is the categories above, so a loop in bad data cannot open forever. */
function Level(props: { t: CatalogMessages; locale: Locale; categoryId: FoodId | null; depth: number; path: readonly FoodId[] }) {
  const { t, categoryId } = props;
  const api = useCatalogApi();
  const members = useQuery(api.catalog.browse.queryOptions({ input: { category_id: categoryId } }));
  if (members.isError) {
    return (
      <div className="flex flex-col gap-2">
        <Alert variant="destructive">
          <AlertDescription>{t("browse_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void members.refetch(); }}>{t("retry")}</Button>
      </div>
    );
  }
  if (members.data === undefined) {
    return <Loading t={t} />;
  }
  if (members.data.length === 0) {
    return categoryId === null ? (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyTitle>{t("browse_empty_title")}</EmptyTitle>
          <EmptyDescription>{t("browse_empty_body")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    ) : (
      <p className="ps-9 text-sm text-muted-foreground">{t("browse_category_empty")}</p>
    );
  }
  return (
    <ul className={props.depth === 0 ? "divide-y rounded-lg border" : "ms-4 border-s ps-2"}>
      {members.data.map((food) => (
        <Node key={food.food.id} t={t} locale={props.locale} food={food} depth={props.depth} path={[...props.path, ...(categoryId === null ? [] : [categoryId])]} />
      ))}
    </ul>
  );
}

function Node(props: { t: CatalogMessages; locale: Locale; food: FoodViewWire; depth: number; path: readonly FoodId[] }) {
  const { t, food } = props;
  const api = useCatalogApi();
  const [open, setOpen] = useState(false);
  const isCategory = food.kind === "category";
  const parents = useQuery(api.catalog.parents.queryOptions({ input: { id: food.food.id } }));
  const label = useFoodName(props.locale)(food);
  const inLoop = props.path.includes(food.food.id);
  const gaps = useGaps();
  const gap = gapText(t, gaps.missing?.get(food.food.id) ?? []);
  const names = (parents.data ?? []).map((parent) => parent.food.name);
  return (
    <li>
      <div className="flex items-center gap-1 px-2 py-1">
        {isCategory && !inLoop ? (
          <Button type="button" variant="ghost" size="icon" aria-expanded={open} aria-label={t(open ? "browse_collapse" : "browse_expand", { name: label })} onClick={() => { setOpen(!open); }}>
            <ChevronRight className={`size-4 transition-transform rtl:-scale-x-100 ${open ? "rotate-90 rtl:-rotate-90" : ""}`} aria-hidden="true" />
          </Button>
        ) : (
          <span className="inline-block size-9" aria-hidden="true" />
        )}
        <a href={`/foods/${food.food.id}`} className="min-w-0 flex-1 py-1">
          <span className="block truncate font-medium">{label}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {t(food.food.special !== null ? "browse_kind_special" : isCategory ? "browse_kind_category" : "browse_kind_product")}
            {names.length === 0 ? "" : ` · ${t("browse_in_categories", { names: names.join(", ") })}`}
          </span>
        </a>
        {gap === null ? null : <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium">{gap}</span>}
        {gaps.unconfirmed.has(food.food.id) ? <span className="shrink-0 rounded-full border border-dashed px-2 py-0.5 text-xs font-medium">{t("browse_gap_group")}</span> : null}
      </div>
      {isCategory && open && !inLoop ? <Level t={t} locale={props.locale} categoryId={food.food.id} depth={props.depth + 1} path={props.path} /> : null}
    </li>
  );
}
