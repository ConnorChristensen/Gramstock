"use client";
// The recipe list: search by recipe or ingredient, and each recipe's finished weight.
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { RecipeSummaryWire } from "@gramstock/recipes-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { useFoodName } from "./foods.ts";
import { amountText } from "./format.ts";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6";

export function RecipeList(props: { locale: Locale }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const api = useRecipesApi();
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  const ids = useMemo(() => [...new Set((recipes.data ?? []).flatMap((summary) => summary.food_ids))].sort(), [recipes.data]);
  // The ingredients' names, deleted ones too. Only the search needs them, so the list doesn't wait for them.
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0 });
  const nameOf = useFoodName(props.locale);
  const names = useMemo(() => new Map<FoodId, string>((foods.data ?? []).map((view) => [view.food.id, nameOf(view)])), [foods.data, nameOf]);
  const [search, setSearch] = useState("");
  const wanted = foldText(search.trim());
  const shown = (recipes.data ?? []).filter(
    (summary) => wanted === "" || [summary.recipe.name, ...summary.food_ids.map((id) => names.get(id) ?? "")].some((text) => foldText(text).includes(wanted)),
  );
  return (
    <section className={PAGE}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Button asChild className="h-11 px-4">
          <a href="/recipes/new">
            <Plus className="size-4" aria-hidden="true" />
            {t("new_recipe")}
          </a>
        </Button>
      </div>
      {recipes.isError && recipes.data === undefined ? (
        <div className="flex flex-col gap-2">
          <Alert variant="destructive">
            <AlertDescription>{t("list_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void recipes.refetch(); }}>{t("retry")}</Button>
        </div>
      ) : recipes.data === undefined ? (
        <div role="status" className="flex flex-col gap-1">
          <span className="sr-only">{t("loading")}</span>
          {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-11 w-full" />)}
        </div>
      ) : recipes.data.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_body")}</EmptyDescription>
          </EmptyHeader>
          <Button asChild variant="outline" className="h-11 px-4">
            <a href="/recipes/new">{t("new_recipe")}</a>
          </Button>
        </Empty>
      ) : (
        <>
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input type="search" className="h-11 ps-9" aria-label={t("search_label")} placeholder={t("search_label")} value={search} onChange={(event) => { setSearch(event.target.value); }} />
          </div>
          {shown.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>{t("nothing_matches")}</EmptyTitle>
                <EmptyDescription>{t("nothing_matches_body")}</EmptyDescription>
              </EmptyHeader>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { setSearch(""); }}>{t("clear_search")}</Button>
            </Empty>
          ) : (
            <table className="w-full border-separate border-spacing-0 rounded-lg border text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-b px-4 py-2.5 text-start font-medium">{t("column_recipe")}</th>
                  <th scope="col" className="border-b px-4 py-2.5 text-end font-medium">{t("column_weight")}</th>
                </tr>
              </thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {shown.map((summary) => <Row key={summary.recipe.id} t={t} locale={props.locale} summary={summary} />)}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

function Row(props: { t: RecipesMessages; locale: Locale; summary: RecipeSummaryWire }) {
  const { t, summary } = props;
  const weight = summary.finished.weight_g;
  return (
    <tr>
      <td className="border-b px-4 py-1">
        <a href={`/recipes/${summary.recipe.id}`} className="flex min-h-9 flex-col justify-center font-medium">
          <span className="break-words">{summary.recipe.name}</span>
          {summary.loop === null ? null : (
            <span className="flex items-center gap-1 text-xs font-normal text-destructive">
              <CircleAlert className="size-3 shrink-0" aria-hidden="true" />
              {t("in_loop_short")}
            </span>
          )}
        </a>
      </td>
      <td className="border-b px-4 py-1 text-end whitespace-nowrap">
        {weight === null ? <span className="text-muted-foreground">{t("no_weight")}</span> : amountText(weight, "g", props.locale)}
        {summary.finished.estimated ? <span className="block text-xs text-muted-foreground">{t("estimated")}</span> : null}
      </td>
    </tr>
  );
}
