"use client";
// One recipe to read and scale (E1, E7): its ingredients in step order, the steps beside them, each with its own.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, Pencil, RotateCcw } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { IngredientWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { RecipeId, type FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { recipesErrorOf } from "./errors.ts";
import { isDish, useFoodName } from "./foods.ts";
import { amountText, scaledText } from "./format.ts";
import { loopChain } from "./loop.ts";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";
const CARD = "rounded-xl border";

export function RecipePage(props: { locale: Locale; recipeId: string }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeId.safeParse(props.recipeId);
  return id.success ? <Loader t={t} locale={props.locale} id={id.data} /> : <Failed t={t} message={t("recipe_missing")} />;
}

function Failed(props: { t: RecipesMessages; message: string; retry?: () => void }) {
  return (
    <section className={PAGE}>
      <BackToList t={props.t} />
      <Alert variant="destructive">
        <AlertDescription>{props.message}</AlertDescription>
      </Alert>
      {props.retry === undefined ? null : <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={props.retry}>{props.t("retry")}</Button>}
    </section>
  );
}

function BackToList(props: { t: RecipesMessages }) {
  return (
    <a href="/recipes" className="inline-flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground">
      <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
      {props.t("title")}
    </a>
  );
}

function Loader(props: { t: RecipesMessages; locale: Locale; id: RecipeId }) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const ids = [...new Set((recipe.data?.ingredients ?? []).map((row) => row.food_id))].sort();
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0 });
  // A failed refetch must not take the recipe away from someone cooking from it: only a read that never succeeded is a failure.
  if (recipe.isError && recipe.data === undefined) {
    return recipesErrorOf(recipe.error)?.code === "recipe_not_found" ? (
      <Failed t={t} message={t("recipe_missing")} />
    ) : (
      <Failed t={t} message={t("recipe_failed")} retry={() => { void recipe.refetch(); }} />
    );
  }
  if (foods.isError && foods.data === undefined) {
    return <Failed t={t} message={t("recipe_failed")} retry={() => { void foods.refetch(); }} />;
  }
  if (recipe.data === undefined || (ids.length > 0 && foods.data === undefined)) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }
  if (recipe.data.recipe.archived_at !== null) {
    return (
      <section className={PAGE}>
        <BackToList t={t} />
        <Alert>
          <AlertDescription>{t("recipe_deleted")}</AlertDescription>
        </Alert>
      </section>
    );
  }
  return <Recipe t={t} locale={props.locale} view={recipe.data} foods={foods.data ?? []} />;
}

/** A line with its food's name and its amount as shown. */
interface Shown {
  readonly row: IngredientWire;
  readonly view: FoodViewWire | undefined;
  readonly name: string;
  readonly amount: string;
}

function Recipe(props: { t: RecipesMessages; locale: Locale; view: RecipeViewWire; foods: readonly FoodViewWire[] }) {
  const { t, locale, view } = props;
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const boxId = useId();
  const finished = view.finished.weight_g;
  // Null until something is typed: the box then shows the recipe's own weight, and the amounts are exactly the recipe's.
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed !== null && !(/^\d{1,9}$/u.test(typed.trim()) && Number(typed) > 0);
  const target = typed === null || bad ? null : Number(typed);
  const scalable = view.loop === null && finished !== null;
  const scaled = useQuery({
    ...api.recipes.scaleRecipe.queryOptions({ input: { id: view.recipe.id, target_g: target ?? 1 } }),
    enabled: scalable && target !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  // The names of the recipes in a loop, to say it with (E5).
  const recipes = useQuery({ ...api.recipes.listRecipes.queryOptions(), enabled: view.loop !== null });
  const recipeName = (id: RecipeId) => (recipes.data ?? []).find((summary) => summary.recipe.id === id)?.recipe.name ?? "…";

  const foods = new Map<FoodId, FoodViewWire>(props.foods.map((food) => [food.food.id, food]));
  const amountOf = (row: IngredientWire): string => {
    const measure = foods.get(row.food_id)?.food.measure ?? "g";
    if (typed === null) {
      return amountText(row.amount, measure, locale);
    }
    const at = scaled.data?.ingredients.find((other) => other.id === row.id);
    return bad || scaled.isError || at === undefined ? "–" : scaledText(at.amount, measure, locale);
  };
  const lines: Shown[] = view.ingredients.map((row) => {
    const food = foods.get(row.food_id);
    return { row, view: food, name: food === undefined ? "" : nameOf(food), amount: amountOf(row) };
  });
  const failure = bad ? t("make_error") : target !== null && scaled.isError ? t(recipesErrorOf(scaled.error)?.code === "invalid_amount" ? "make_too_large" : "make_failed") : null;

  return (
    <section className={PAGE}>
      <BackToList t={t} />
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold break-words">{view.recipe.name}</h1>
          <p className="text-sm text-muted-foreground">
            {finished === null ? t("finished_line_unknown") : t(view.finished.estimated ? "finished_line_estimated" : "finished_line", { weight: amountText(finished, "g", locale) })}
          </p>
          <a href={`/foods/${view.recipe.output_food_id}`} className="w-fit py-1 text-sm underline">{t("dish_link", { name: view.recipe.name })}</a>
        </div>
        <Button asChild variant="outline" className="h-11 px-4">
          <a href={`/recipes/${view.recipe.id}/edit`}>
            <Pencil className="size-4" aria-hidden="true" />
            {t("edit")}
          </a>
        </Button>
      </div>
      {view.loop === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{t("loop_alert", { chain: loopChain(view.loop, recipeName) })}</AlertDescription>
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className={CARD}>
          <div className="flex flex-col gap-3 p-4 pb-3">
            {scalable ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={boxId} className="text-sm font-medium">{t("make_label")}</label>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative w-40">
                      <Input
                        id={boxId}
                        className="h-11 pe-8 text-end"
                        inputMode="numeric"
                        value={typed ?? String(Math.round(finished))}
                        aria-invalid={failure !== null}
                        aria-describedby={`${boxId}-hint`}
                        onChange={(event) => { setTyped(event.target.value); }}
                      />
                      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">{"g"}</span>
                    </div>
                    <Button type="button" variant="ghost" className="h-11 px-3" onClick={() => { setTyped(null); }}>
                      <RotateCcw className="size-4" aria-hidden="true" />
                      {t("make_reset", { weight: amountText(finished, "g", locale) })}
                    </Button>
                  </div>
                </div>
                <p id={`${boxId}-hint`} role={failure === null ? undefined : "alert"} className={`text-sm ${failure === null ? "text-muted-foreground" : "text-destructive"}`}>
                  {failure ?? t("make_hint")}
                </p>
              </>
            ) : null}
            <h2 className="font-medium">{t("ingredients")}</h2>
          </div>
          {lines.length === 0 ? (
            <p className="border-t p-4 text-sm text-muted-foreground">{t("no_ingredients")}</p>
          ) : (
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-y px-4 py-2 text-start font-medium">{t("column_food")}</th>
                  <th scope="col" className="border-y px-4 py-2 text-end font-medium">{t("column_amount")}</th>
                </tr>
              </thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {lines.map((line) => (
                  <tr key={line.row.id}>
                    <td className="border-b px-4 py-2.5">
                      <span className="block font-medium break-words">{line.name}</span>
                      {notes(t, line).map((note) => <span key={note} className="block text-muted-foreground break-words">{note}</span>)}
                    </td>
                    <td className="border-b px-4 py-2.5 text-end whitespace-nowrap">{line.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className={`${CARD} p-4`}>
          <h2 className="mb-2 font-medium">{t("steps")}</h2>
          <ol className="flex flex-col divide-y">
            {view.steps.map((step, index) => {
              const own = lines.filter((line) => line.row.step_id === step.id);
              return (
                <li key={step.id} className="flex gap-3 py-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">{index + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-col gap-3">
                    {own.length === 0 ? null : (
                      <ul aria-label={t("step_ingredients", { number: index + 1 })} className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                        {own.map((line) => (
                          <li key={line.row.id} className="flex gap-3">
                            <span className="w-20 shrink-0 text-end font-semibold">{line.amount}</span>
                            <span className="min-w-0 break-words">{line.name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-sm leading-relaxed break-words whitespace-pre-line">{step.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** What is said under a food's name: the line's note, the recipe it comes from, whether it is optional or gone. */
function notes(t: RecipesMessages, line: Shown): string[] {
  const food = line.view;
  return [
    line.row.note,
    food !== undefined && isDish(food) ? t("from_recipe", { name: food.food.name }) : null,
    line.row.optional ? t("optional") : null,
    food !== undefined && food.food.archived_at !== null ? t("food_deleted") : null,
  ].filter((note) => note !== null);
}
