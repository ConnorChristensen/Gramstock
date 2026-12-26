"use client";
// One recipe to read and scale (E1, E7): its ingredients together, in step order, the steps beside them, each with its own.
// With stock, each ingredient says what there is of it (E8). Choosing an ingredient opens its food beside the recipe (E1).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChefHat, CookingPot, Pencil, RotateCcw, Ruler } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { LineStockWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { RecipeId, type FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { byFood, sum } from "./combine.ts";
import { lastCookedSentence } from "./last-cooked.ts";
import { AmountHeld, CARD, COLUMNS, IngredientTable, StepList } from "./recipe-cards.tsx";
import { Unconverted } from "./unconverted.tsx";
import { UndoCook } from "./undo-cook.tsx";
import { togetherNotes } from "./ingredient-notes.ts";
import { recipesErrorOf } from "./errors.ts";
import { BesideFood, FoodButton, useFoodPanel, type FoodCard, type FoodPanelContents } from "./food-panel.tsx";
import { useFoodName, useOpenedFoodName } from "./foods.ts";
import { amountText, namesText, scaledText, unitSymbol } from "./format.ts";
import { loopChain } from "./loop.ts";
import { PastDateWarning, reliedOn } from "./past-dates.tsx";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import { isUsable, type UsableLine } from "./usable.ts";

const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";

interface Panels extends FoodPanelContents {
  /** Another module's button beside the recipe's own, such as "Add to plan". */
  readonly action?: ReactNode;
  /** Another module's card under the steps: nutrition. */
  readonly nutrition?: FoodCard | undefined;
}

export function RecipePage(props: { locale: Locale; recipeId: string } & Panels) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeId.safeParse(props.recipeId);
  return id.success ? <Loader t={t} locale={props.locale} id={id.data} food={props.food} stock={props.stock} action={props.action} nutrition={props.nutrition} /> : <Failed t={t} message={t("recipe_missing")} />;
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

function Loader(props: { t: RecipesMessages; locale: Locale; id: RecipeId } & Panels) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const ids = [...new Set((recipe.data?.ingredients ?? []).flatMap((row) => row.food_id ?? []))].sort();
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
  if (recipe.data.recipe.unconverted) {
    return <Unconverted t={t} locale={props.locale} view={recipe.data} foods={foods.data ?? []} food={props.food} stock={props.stock} action={props.action} nutrition={props.nutrition} />;
  }
  return <Recipe t={t} locale={props.locale} view={recipe.data} foods={foods.data ?? []} food={props.food} stock={props.stock} action={props.action} nutrition={props.nutrition} />;
}

/** A line with its food's name and its amount as shown. */
interface Shown {
  readonly row: UsableLine;
  readonly view: FoodViewWire | undefined;
  readonly name: string;
  readonly amount: string;
}

function Recipe(props: { t: RecipesMessages; locale: Locale; view: RecipeViewWire; foods: readonly FoodViewWire[] } & Panels) {
  const { t, locale, view } = props;
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const boxId = useId();
  const panel = useFoodPanel();
  const { chosen, choose } = panel;
  const [showOriginals, setShowOriginals] = useState(false);
  const finished = view.finished.weight_g;
  // Null until something is typed: the box then shows the recipe's own weight, and the amounts are exactly the recipe's.
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed !== null && !(/^\d{1,9}$/u.test(typed.trim()) && Number(typed) > 0);
  const target = typed === null || bad ? null : Number(typed);
  const scalable = view.loop === null && finished !== null;
  // Carried to cooking, so that it starts with the batch being looked at.
  const batch = target === null ? "" : `?make=${String(target)}`;
  const scaled = useQuery({
    ...api.recipes.scaleRecipe.queryOptions({ input: { id: view.recipe.id, target_g: target ?? 1 } }),
    enabled: scalable && target !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  // Null without the stock module, in a loop and with no ingredients: then the table says only the amounts.
  const check = useQuery({
    ...api.recipes.checkStock.queryOptions({ input: { id: view.recipe.id, target_g: target } }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  // E8a: what the batch would take, for the packages past their date it relies on.
  const plan = useQuery({
    ...api.recipes.planCook.queryOptions({ input: { id: view.recipe.id, target_g: target } }),
    enabled: check.data !== undefined && check.data !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const stock = check.data ? new Map(check.data.lines.map((line) => [line.ingredient_id, line])) : null;
  // What is missing inside a dish, and what is left out of a category, isn't among this recipe's own ingredients, so their names are read apart.
  const missingIds = [...new Set((check.data?.lines ?? []).flatMap((line) => (line.status === "stocked" ? [...(line.made_from?.missing ?? []), ...line.left_out] : [])))].sort();
  const missingFoods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: missingIds } }), enabled: missingIds.length > 0 });
  const missingName = (id: FoodId) => {
    const food = (missingFoods.data ?? []).find((other) => other.food.id === id);
    return food === undefined ? "…" : nameOf(food);
  };
  // The names of the recipes in a loop, to say it with (E5).
  const recipes = useQuery({ ...api.recipes.listRecipes.queryOptions(), enabled: view.loop !== null });
  const recipeName = (id: RecipeId) => (recipes.data ?? []).find((summary) => summary.recipe.id === id)?.recipe.name ?? "…";

  const foods = new Map<FoodId, FoodViewWire>(props.foods.map((food) => [food.food.id, food]));
  // What the lines come to together, in the batch being looked at; null while that can't be said.
  const totalOf = (rows: readonly UsableLine[]): number | null => {
    if (typed === null) {
      return sum(rows.map((row) => row.amount));
    }
    const found = rows.flatMap((row) => scaled.data?.ingredients.filter(isUsable).find((other) => other.id === row.id)?.amount ?? []);
    return bad || scaled.isError || found.length < rows.length ? null : sum(found);
  };
  const amountOf = (rows: readonly UsableLine[]): string => {
    const first = rows[0];
    const measure = (first === undefined ? undefined : foods.get(first.food_id)?.food.measure) ?? "g";
    const total = totalOf(rows);
    return total === null ? "–" : typed === null ? amountText(total, measure, locale) : scaledText(total, measure, locale);
  };
  const lines: Shown[] = view.ingredients.filter(isUsable).map((row) => {
    const food = foods.get(row.food_id);
    return { row, view: food, name: food === undefined ? "" : nameOf(food), amount: amountOf([row]) };
  });
  // The table lists each food once; the steps keep their own lines.
  const together = byFood(view.ingredients.filter(isUsable));
  // Each required line is told the food's whole need, which leaves the optional ones out (E8). When all are optional,
  // each is told only its own, so those are added up.
  const stockOf = (rows: readonly UsableLine[]): LineStockWire | undefined => {
    const required = rows.find((row) => !row.optional);
    if (required !== undefined) {
      return stock?.get(required.id);
    }
    const found = rows.flatMap((row) => stock?.get(row.id) ?? []);
    const [first] = found;
    if (first === undefined || found.length < rows.length || first.status !== "stocked") {
      return first;
    }
    const need = sum(found.map((line) => (line.status === "stocked" ? line.need : 0)));
    return { ...first, need, have: Math.min(first.in_stock, need) };
  };
  const failure = bad ? t("make_error") : target !== null && scaled.isError ? t(recipesErrorOf(scaled.error)?.code === "invalid_amount" ? "make_too_large" : "make_failed") : null;

  // Stock that is there and can't be counted, once for each food however many lines use it.
  const uncounted = new Map(
    lines.flatMap((line) => {
      const found = stock?.get(line.row.id);
      return found?.status === "stocked" && found.left_out.length > 0 ? [[line.row.food_id, { line, leftOut: found.left_out }] as const] : [];
    }),
  );

  // E9a: the line each ingredient of a pasted recipe came from.
  const pasted = lines.some((line) => line.row.original_text !== null);

  // An edit can take the chosen ingredient out of the recipe; its panel stays open, still under its name.
  const chosenName = useOpenedFoodName(locale, chosen, props.foods);

  const page = (
    <section className={PAGE}>
      <BackToList t={t} />
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold break-words">{view.recipe.name}</h1>
          <div className="flex flex-wrap items-center gap-x-2">
          <p className="text-sm text-muted-foreground">
            {finished === null ? t("finished_line_unknown") : t(view.finished.estimated ? "finished_line_estimated" : "finished_line", { weight: amountText(finished, "g", locale) })}
            {view.last_cook === null ? null : ` ${lastCookedSentence(t, view.last_cook.cooked_at, locale)}`}
          </p>
          {view.last_cook === null ? null : <UndoCook key={view.last_cook.id} t={t} locale={locale} cook={view.last_cook} recipeName={view.recipe.name} />}
          </div>
          <a href={`/foods/${view.recipe.output_food_id}`} className="w-fit py-1 text-sm underline">{t("dish_link", { name: view.recipe.name })}</a>
        </div>
        <div className="flex flex-wrap gap-2">
          {props.action}
          {/* The recipe of one planned meal is changed by planning the meal again (F14). */}
          {view.recipe.from_template_id !== null ? null : (
            <Button asChild variant="outline" className="h-11 px-4">
              <a href={`/recipes/${view.recipe.id}/edit`}>
                <Pencil className="size-4" aria-hidden="true" />
                {t("edit")}
              </a>
            </Button>
          )}
          {/* A recipe in a loop can't be cooked (E5). */}
          {view.loop !== null ? null : (
            <>
              <Button asChild variant="outline" className="h-11 px-4">
                <a href={`/recipes/${view.recipe.id}/cooked${batch}`}>
                  <CookingPot className="size-4" aria-hidden="true" />
                  {t("cooked")}
                </a>
              </Button>
              <Button asChild className="h-11 px-4">
                <a href={`/recipes/${view.recipe.id}/cook${batch}`}>
                  <ChefHat className="size-4" aria-hidden="true" />
                  {t("start_cooking")}
                </a>
              </Button>
            </>
          )}
        </div>
      </div>
      {view.loop === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{t("loop_alert", { chain: loopChain(view.loop, recipeName) })}</AlertDescription>
        </Alert>
      )}
      {[...uncounted].map(([food, { line, leftOut }]) => {
        const measure = line.view?.food.measure ?? "g";
        return (
          <Alert key={food} variant="destructive">
            <AlertDescription>{t("left_out_alert", { name: line.name, measure: unitSymbol(measure), other: unitSymbol(measure === "g" ? "ml" : "g"), products: namesText(leftOut.map(missingName), locale) })}{" "}
              <a href={`/foods/${food}`} className="underline">{t("left_out_fix", { name: line.name })}</a>
            </AlertDescription>
          </Alert>
        );
      })}
      {bad ? null : <PastDateWarning t={t} locale={locale} entries={reliedOn(plan.data)} />}
      {/* Two columns by the room the recipe has, not the window's width: the food's panel takes some of it. */}
      <div className="@container">
      <div className={COLUMNS}>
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium">{t("ingredients")}</h2>
              {pasted ? (
                <Button type="button" variant="ghost" className="h-11 px-3 md:h-9" onClick={() => { setShowOriginals((shown) => !shown); }}>
                  <Ruler className="size-4" aria-hidden="true" />
                  {t(showOriginals ? "hide_originals" : "show_originals")}
                </Button>
              ) : null}
            </div>
          </div>
          <IngredientTable
            t={t}
            inStock={stock !== null}
            rows={together.map((rows) => {
              const [row] = rows;
              const food = foods.get(row.food_id);
              const measure = food?.food.measure ?? "g";
              const found = stockOf(rows);
              const notes = [...togetherNotes(t, rows, food, () => amountOf(rows.filter((each) => each.optional))), ...(found?.status === "stocked" && found.frozen > 0 ? [t("in_freezer", { amount: amountText(found.frozen, measure, locale) })] : [])];
              // A box that can't be read says nothing about stock either.
              const said = bad || found === undefined ? null : found;
              const total = totalOf(rows);
              const short = said?.status === "stocked" && said.have < said.need;
              const made = short ? said.made_from : null;
              const none = said?.status === "stocked" && said.in_stock === 0;
              const optional = rows.every((each) => each.optional);
              // What the two numbers don't show: the food is used elsewhere in the batch too, or shares its stock.
              const required = totalOf(rows.filter((each) => !each.optional));
              const shared = short && !optional && (said.need !== required || said.have !== said.in_stock);
              const originals = rows.flatMap((each) => (each.original_text === null ? [] : [{ id: each.id, text: each.original_text }]));
              return {
                id: row.id,
                chosen: row.food_id === chosen,
                about: (
                  <>
                    <FoodButton id={row.food_id} name={food === undefined ? "" : nameOf(food)} chosen={chosen} onChoose={choose} className="flex font-medium" />
                    {notes.map((note) => (
                      <span key={note} className="block text-muted-foreground break-words">{note}</span>
                    ))}
                    {shared ? <span className="block text-muted-foreground">{t("have_of", { have: scaledText(said.have, measure, locale), need: scaledText(said.need, measure, locale) })}</span> : null}
                    {made === null ? null : (
                      <span className="block text-muted-foreground break-words">
                        {made.missing.length === 0 ? t(none ? "it_can_be_made" : "rest_can_be_made") : t(none ? "it_missing" : "rest_missing", { names: namesText(made.missing.map(missingName), locale) })}
                      </span>
                    )}
                    {showOriginals ? originals.map((original) => <span key={original.id} className="block text-muted-foreground break-words" dir="auto">{t("original_line", { text: original.text })}</span>) : null}
                  </>
                ),
                // A dish that can be made isn't short, and an optional ingredient that is stops nothing.
                amount:
                  said === null || total === null ? (
                    amountOf(rows)
                  ) : (
                    <Held t={t} locale={locale} line={said} total={total} need={amountOf(rows)} measure={measure} short={short && !optional && made?.missing.length !== 0} />
                  ),
              };
            })}
          />
          {check.isError || plan.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4">
              <p role="alert" className="text-sm text-destructive">{t("stock_failed")}</p>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void check.refetch(); if (plan.isError) { void plan.refetch(); } }}>{t("retry")}</Button>
            </div>
          ) : check.data && !bad ? (
            <p className="border-t p-4 text-sm">{check.data.missing.length === 0 ? t("all_in_stock") : t("foods_missing", { count: check.data.missing.length })}</p>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <StepList
            t={t}
            steps={view.steps.map((step) => ({
              id: step.id,
              text: step.text,
              lines: lines
                .filter((line) => line.row.step_id === step.id)
                .map((line) => (
                  <li key={line.row.id} className="flex gap-3">
                    <span className="w-20 shrink-0 text-end font-semibold">{line.amount}</span>
                    <FoodButton id={line.row.food_id} name={line.name} chosen={chosen} onChoose={choose} className="min-w-0" />
                  </li>
                )),
            }))}
          />
          {props.nutrition?.(choose)}
        </div>
      </div>
      </div>
    </section>
  );

  // One tree with the panel open or not, so the recipe (and what is typed in "Make about") stays as it is.
  return <BesideFood t={t} panel={panel} name={chosenName} food={props.food} stock={props.stock}>{page}</BesideFood>;
}

/** E8: what is needed / what stock has. Both exact when there isn't enough and rounding would make them read the same. */
function Held(props: { t: RecipesMessages; locale: Locale; line: LineStockWire; total: number; need: string; measure: "g" | "ml"; short: boolean }) {
  const { t, locale, line, total, measure, short } = props;
  if (line.status === "not_stocked") {
    return <AmountHeld need={props.need} have={t("not_stocked")} short={false} />;
  }
  const exact = short && scaledText(line.in_stock, measure, locale) === scaledText(total, measure, locale);
  const text = (value: number) => (exact ? amountText(value, measure, locale) : scaledText(value, measure, locale));
  return <AmountHeld need={exact ? text(total) : props.need} have={text(line.in_stock)} short={short} />;
}
