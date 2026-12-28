"use client";
// The recipe list: the recipes and templates by name, search by recipe or ingredient, each recipe's finished weight, and with
// stock what can be cooked now (E8). A template is marked as one (E12): it weighs what each person needs, and names the parts
// that can't be filled, not foods.
import { useQuery } from "@tanstack/react-query";
import { Check, CircleAlert, ClipboardPaste, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { RecipeSummaryWire } from "@gramstock/recipes-contract/wire";
import type { TemplateView } from "@gramstock/recipes-contract/inputs";
import type { RecipeType } from "@gramstock/recipes-contract/records";
import type { FoodId, RecipeId, RecipeTemplateId, RecipeTemplatePartId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@gramstock/ui/components/empty";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { partName, useFoodName } from "./foods.ts";
import { amountText, namesText } from "./format.ts";
import { lastCookedCell } from "./last-cooked.ts";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import { RECIPE_TYPES, TYPE_LABELS } from "./type-field.tsx";

const PAGE = "mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6";

/** The categories, products and recipes a part names, and the foods ticked in them. */
const foodsOf = (part: TemplateView["parts"][number]): readonly FoodId[] => part.rows.flatMap((row) => [row.food_id, ...row.ticked]);

export function RecipeList(props: { locale: Locale }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const api = useRecipesApi();
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  const templates = useQuery(api.recipes.listTemplates.queryOptions());
  // Null without the stock module: then there is no Stock column and no filter.
  const cookable = useQuery(api.recipes.cookableNow.queryOptions());
  const stock = useMemo(() => (cookable.data ? new Map(cookable.data.recipes.map((row) => [row.recipe_id, row.missing])) : null), [cookable.data]);
  const bowls = useMemo(() => new Map((cookable.data?.templates ?? []).map((row) => [row.template_id, row.missing])), [cookable.data]);
  const ids = useMemo(
    () =>
      [
        ...new Set([
          ...(recipes.data ?? []).flatMap((summary) => summary.food_ids),
          ...(cookable.data?.recipes ?? []).flatMap((row) => row.missing ?? []),
          ...(templates.data ?? []).flatMap((view) => view.parts.flatMap(foodsOf)),
        ]),
      ].sort(),
    [recipes.data, cookable.data, templates.data],
  );
  // The names of the ingredients, of what is missing and of what templates allow, deleted ones too. The list doesn't wait for them.
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0 });
  const nameOf = useFoodName(props.locale);
  const names = useMemo(() => new Map<FoodId, string>((foods.data ?? []).map((view) => [view.food.id, nameOf(view)])), [foods.data, nameOf]);
  const [search, setSearch] = useState("");
  const [onlyCookable, setOnlyCookable] = useState(false);
  const [type, setType] = useState<RecipeType | null>(null);
  const wanted = foldText(search.trim());
  const isCookable = (id: RecipeId) => stock?.get(id)?.length === 0;
  const isFillable = (id: RecipeTemplateId) => bowls.get(id)?.length === 0;
  const filtering = onlyCookable && stock !== null;
  // Every recipe the filter shows can be cooked, so a Stock column would say nothing.
  const stockColumn = stock !== null && !filtering;
  const found = (texts: readonly string[]) => wanted === "" || texts.some((text) => foldText(text).includes(wanted));
  const byName = new Intl.Collator(props.locale);
  const entries: Entry[] = [
    ...(recipes.data ?? []).map((summary): Entry => ({ kind: "recipe", name: summary.recipe.name, type: summary.recipe.type, summary })),
    ...(templates.data ?? []).map((view): Entry => ({ kind: "template", name: view.template.name, type: view.template.type, view })),
  ];
  const canBeMade = (entry: Entry) => (entry.kind === "recipe" ? isCookable(entry.summary.recipe.id) : isFillable(entry.view.template.id));
  const wordsOf = (entry: Entry): string[] =>
    entry.kind === "recipe"
      ? [entry.name, ...entry.summary.food_ids.map((id) => names.get(id) ?? "")]
      : [entry.name, ...entry.view.parts.flatMap((part) => [partName(part, names), ...foodsOf(part).map((food) => names.get(food) ?? "")])];
  // Each row of filters counts within what the other one shows; neither counts the search.
  const ofType = type === null ? entries : entries.filter((entry) => entry.type === type);
  const ofStock = filtering ? entries.filter(canBeMade) : entries;
  const shown = ofStock.filter((entry) => (type === null || entry.type === type) && found(wordsOf(entry))).sort((a, b) => byName.compare(a.name, b.name));
  const clear = () => {
    setSearch("");
    setOnlyCookable(false);
    setType(null);
  };
  return (
    <section className={PAGE}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline" className="h-11 px-4">
            <a href="/recipes/import">
              <ClipboardPaste className="size-4" aria-hidden="true" />
              {t("import_recipe")}
            </a>
          </Button>
          <Button asChild variant="outline" className="h-11 px-4">
            <a href="/recipes/templates/new">
              <Plus className="size-4" aria-hidden="true" />
              {t("new_template")}
            </a>
          </Button>
          <Button asChild className="h-11 px-4">
            <a href="/recipes/new">
              <Plus className="size-4" aria-hidden="true" />
              {t("new_recipe")}
            </a>
          </Button>
        </div>
      </div>
      {(recipes.isError && recipes.data === undefined) || (templates.isError && templates.data === undefined) ? (
        <div className="flex flex-col gap-2">
          <Alert variant="destructive">
            <AlertDescription>{t("list_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void recipes.refetch(); void templates.refetch(); }}>{t("retry")}</Button>
        </div>
      ) : recipes.data === undefined || templates.data === undefined ? (
        <div role="status" className="flex flex-col gap-1">
          <span className="sr-only">{t("loading")}</span>
          {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-11 w-full" />)}
        </div>
      ) : entries.length === 0 ? (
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
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" className="h-11 ps-9" aria-label={t("search_label")} placeholder={t("search_label")} value={search} onChange={(event) => { setSearch(event.target.value); }} />
            </div>
            {stock === null ? null : (
              <div role="group" aria-label={t("filter_label")} className="flex flex-wrap gap-2">
                <Filter label={t("filter_all")} count={ofType.length} locale={props.locale} on={!onlyCookable} choose={() => { setOnlyCookable(false); }} />
                <Filter label={t("filter_cookable")} count={ofType.filter(canBeMade).length} locale={props.locale} on={onlyCookable} choose={() => { setOnlyCookable(true); }} />
              </div>
            )}
            {/* On a phone the types are one row that scrolls sideways. */}
            <div role="group" aria-label={t("column_type")} className="flex max-w-full gap-2 overflow-x-auto p-0.5 *:shrink-0 sm:flex-wrap">
              <Filter label={t("filter_all_types")} count={ofStock.length} locale={props.locale} on={type === null} choose={() => { setType(null); }} />
              {RECIPE_TYPES.map((each) => (
                <Filter key={each} label={t(TYPE_LABELS[each])} count={ofStock.filter((entry) => entry.type === each).length} locale={props.locale} on={type === each} choose={() => { setType(each); }} />
              ))}
            </div>
          </div>
          {cookable.isError && cookable.data === undefined ? (
            <div className="flex flex-col gap-2">
              <Alert variant="destructive">
                <AlertDescription>{t("stock_failed")}</AlertDescription>
              </Alert>
              <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void cookable.refetch(); }}>{t("retry")}</Button>
            </div>
          ) : null}
          {shown.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyTitle>{t("nothing_matches")}</EmptyTitle>
                <EmptyDescription>{t("nothing_matches_filtered_body")}</EmptyDescription>
              </EmptyHeader>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={clear}>{t("clear_search")}</Button>
            </Empty>
          ) : (
            <table className="w-full border-separate border-spacing-0 rounded-lg border text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-b px-2 py-2.5 text-start font-medium sm:px-4">{t("column_recipe")}</th>
                  <th scope="col" className="hidden border-b px-2 py-2.5 text-start font-medium sm:table-cell sm:px-4">{t("column_type")}</th>
                  <th scope="col" className="border-b px-2 py-2.5 text-end font-medium sm:px-4">{t("column_weight")}</th>
                  <th scope="col" className="hidden border-b px-2 py-2.5 text-start font-medium sm:table-cell sm:px-4">{t("column_last_cooked")}</th>
                  {stockColumn ? <th scope="col" className="border-b px-2 py-2.5 text-start font-medium sm:px-4">{t("column_stock")}</th> : null}
                </tr>
              </thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {shown.map((entry) =>
                  entry.kind === "template" ? (
                    <TemplateRow key={entry.view.template.id} t={t} locale={props.locale} view={entry.view} stock={stockColumn ? { missing: bowls.get(entry.view.template.id) ?? null } : null} names={names} />
                  ) : (
                    <Row key={entry.summary.recipe.id} t={t} locale={props.locale} summary={entry.summary} stock={stockColumn ? { missing: stock.get(entry.summary.recipe.id) ?? null } : null} names={names} />
                  ),
                )}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

type Entry = { readonly name: string; readonly type: RecipeType | null } & ({ readonly kind: "recipe"; readonly summary: RecipeSummaryWire } | { readonly kind: "template"; readonly view: TemplateView });

function typeText(t: RecipesMessages, type: RecipeType | null): string {
  return t(type === null ? "no_type" : TYPE_LABELS[type]);
}

/** On a phone the type is under the name; wider, it has a column. */
function TypeUnderName(props: { t: RecipesMessages; type: RecipeType | null }) {
  return <span className="block text-xs text-muted-foreground sm:hidden">{typeText(props.t, props.type)}</span>;
}

function TypeCell(props: { t: RecipesMessages; type: RecipeType | null }) {
  return <td className="hidden border-b px-2 py-1 text-muted-foreground sm:table-cell sm:px-4">{typeText(props.t, props.type)}</td>;
}

/** A template was last cooked when a meal made from it was (F14). */
function TemplateRow(props: { t: RecipesMessages; locale: Locale; view: TemplateView; stock: { readonly missing: readonly RecipeTemplatePartId[] | null } | null; names: ReadonlyMap<FoodId, string> }) {
  const { parts } = props.view;
  const missing = props.stock?.missing ?? null;
  return (
    <tr>
      <td className="border-b px-2 py-1 sm:px-4">
        <a href={`/recipes/templates/${props.view.template.id}`} className="flex min-h-9 flex-wrap items-center gap-2 font-medium">
          <span className="break-words">{props.view.template.name}</span>
          <Badge variant="outline">{props.t("template_badge")}</Badge>
        </a>
        <TypeUnderName t={props.t} type={props.view.template.type} />
      </td>
      <TypeCell t={props.t} type={props.view.template.type} />
      <td className="border-b px-2 py-1 text-end sm:px-4">{props.t("per_person")}</td>
      <td className="hidden border-b px-2 py-1 whitespace-nowrap text-muted-foreground sm:table-cell sm:px-4">{lastCookedCell(props.t, props.view.last_cooked_at, props.locale)}</td>
      {props.stock === null ? null : (
        <td className="border-b px-2 py-1 sm:px-4">
          <Cookability t={props.t} locale={props.locale} missing={missing === null ? null : parts.filter((part) => missing.includes(part.id)).map((part) => partName(part, props.names))} />
        </td>
      )}
    </tr>
  );
}

function Filter(props: { label: string; count: number; locale: Locale; on: boolean; choose: () => void }) {
  return (
    <Button type="button" variant={props.on ? "default" : "outline"} className="h-11 gap-2 px-3" aria-pressed={props.on} onClick={props.choose}>
      {props.label}
      <span className="font-normal tabular-nums">{new Intl.NumberFormat(props.locale).format(props.count)}</span>
    </Button>
  );
}

/** "Cookable now", or the first two foods or parts that are missing and how many more. A name not read yet is empty. */
function Cookability(props: { t: RecipesMessages; locale: Locale; missing: readonly string[] | null }) {
  const { t, missing } = props;
  if (missing === null) {
    return <span className="text-muted-foreground">{"–"}</span>;
  }
  if (missing.length === 0) {
    return (
      <span className="flex items-start gap-1.5 text-muted-foreground">
        <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t("cookable")}
      </span>
    );
  }
  const names = namesText(missing.slice(0, 2).map((name) => (name === "" ? "…" : name)), props.locale);
  return (
    <span className="flex items-start gap-1.5">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">
        {missing.length > 2 ? t("missing_more", { count: missing.length, names, more: missing.length - 2 }) : t("missing", { count: missing.length, names })}
      </span>
    </span>
  );
}

function Row(props: { t: RecipesMessages; locale: Locale; summary: RecipeSummaryWire; stock: { readonly missing: readonly FoodId[] | null } | null; names: ReadonlyMap<FoodId, string> }) {
  const { t, summary } = props;
  const weight = summary.finished.weight_g;
  return (
    <tr>
      <td className="border-b px-2 py-1 sm:px-4">
        <a href={`/recipes/${summary.recipe.id}`} className="flex min-h-9 flex-col justify-center font-medium">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-words">{summary.recipe.name}</span>
            {summary.recipe.unconverted ? <Badge variant="outline">{t("not_converted")}</Badge> : null}
          </span>
          {summary.loop === null ? null : (
            <span className="flex items-center gap-1 text-xs font-normal text-destructive">
              <CircleAlert className="size-3 shrink-0" aria-hidden="true" />
              {t("in_loop_short")}
            </span>
          )}
        </a>
        <TypeUnderName t={t} type={summary.recipe.type} />
      </td>
      <TypeCell t={t} type={summary.recipe.type} />
      <td className="border-b px-2 py-1 text-end whitespace-nowrap sm:px-4">
        {weight === null ? <span className="text-muted-foreground">{t("no_weight")}</span> : amountText(weight, "g", props.locale)}
        {summary.finished.estimated ? <span className="block text-xs text-muted-foreground">{t("estimated")}</span> : null}
      </td>
      <td className="hidden border-b px-2 py-1 whitespace-nowrap text-muted-foreground sm:table-cell sm:px-4">{lastCookedCell(t, summary.last_cook?.cooked_at ?? null, props.locale)}</td>
      {props.stock === null ? null : (
        <td className="border-b px-2 py-1 sm:px-4">
          <Cookability t={t} locale={props.locale} missing={props.stock.missing?.map((id) => props.names.get(id) ?? "") ?? null} />
        </td>
      )}
    </tr>
  );
}
