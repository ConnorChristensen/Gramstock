"use client";
// Browsing the food list as a tree (B10): the top level (foods in no category) first, each category opening to what is inside it.
// A food in several categories appears under each, and every food says which categories it is in. Opening a food goes to its form.
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useCatalogApi } from "./api.tsx";
import { catalogMessages, type CatalogMessages, type Locale } from "./messages.ts";
import { useFoodName } from "./product-name.ts";

const PAGE = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-2 sm:p-4";

export function FoodBrowser(props: { locale: Locale }) {
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  return (
    <section className={PAGE}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("browse_title")}</h1>
        <a href="/foods/new" className="text-sm underline">{t("browse_new")}</a>
      </div>
      <Level t={t} locale={props.locale} categoryId={null} depth={0} path={[]} />
    </section>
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
    return (
      <div role="status" className="flex flex-col gap-1">
        <span className="sr-only">{t("browse_loading")}</span>
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-9 w-full" />)}
      </div>
    );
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
            {t(isCategory ? "browse_kind_category" : "browse_kind_product")}
            {names.length === 0 ? "" : ` · ${t("browse_in_categories", { names: names.join(", ") })}`}
          </span>
        </a>
      </div>
      {isCategory && open && !inLoop ? <Level t={t} locale={props.locale} categoryId={food.food.id} depth={props.depth + 1} path={props.path} /> : null}
    </li>
  );
}
