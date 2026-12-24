"use client";
// One recipe to read and scale (E1, E7): its ingredients in step order, the steps beside them, each with its own.
// With stock, each ingredient says what there is of it (E8). Choosing an ingredient opens its food beside the recipe (E1).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChefHat, CookingPot, CircleAlert, Pencil, RotateCcw, X } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { IngredientWire, LineStockWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { RecipeId, type FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gramstock/ui/components/tabs";
import { useMediaQuery } from "@gramstock/ui/hooks/use-media-query";
import { useRecipesApi } from "./api.tsx";
import { lastCookedSentence } from "./last-cooked.ts";
import { UndoCook } from "./undo-cook.tsx";
import { ingredientNotes } from "./ingredient-notes.ts";
import { recipesErrorOf } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import { amountText, namesText, scaledText } from "./format.ts";
import { loopChain } from "./loop.ts";
import { PastDateWarning, reliedOn } from "./past-dates.tsx";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";
const CARD = "rounded-xl border";
/** From this width a food opens beside the recipe; below it, over it. */
const WIDE = "(min-width: 1024px)";

/** What the panel shows of a food. The shell provides it, since this module can't import the catalog's or stock's screens. */
type FoodPanel = (foodId: FoodId) => ReactNode;

/** `stock` is left out without the stock module, and then the panel has no tabs. */
interface Panels {
  readonly food: FoodPanel;
  readonly stock?: FoodPanel | undefined;
  /** Another module's button beside the recipe's own, such as "Add to plan". */
  readonly action?: ReactNode;
}

type PanelTab = "stock" | "food";

export function RecipePage(props: { locale: Locale; recipeId: string } & Panels) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeId.safeParse(props.recipeId);
  return id.success ? <Loader t={t} locale={props.locale} id={id.data} food={props.food} stock={props.stock} action={props.action} /> : <Failed t={t} message={t("recipe_missing")} />;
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
  return <Recipe t={t} locale={props.locale} view={recipe.data} foods={foods.data ?? []} food={props.food} stock={props.stock} action={props.action} />;
}

/** A line with its food's name and its amount as shown. */
interface Shown {
  readonly row: IngredientWire;
  readonly view: FoodViewWire | undefined;
  readonly name: string;
  readonly amount: string;
}

function Recipe(props: { t: RecipesMessages; locale: Locale; view: RecipeViewWire; foods: readonly FoodViewWire[] } & Panels) {
  const { t, locale, view } = props;
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const boxId = useId();
  const wide = useMediaQuery(WIDE);
  const [chosen, setChosen] = useState<FoodId | null>(null);
  // Kept from one ingredient to the next, so their stock can be looked through one after another.
  const [tab, setTab] = useState<PanelTab>("stock");
  // What opened the panel, so that closing it beside the recipe puts the focus back there (the modal does so itself).
  const opener = useRef<HTMLButtonElement | null>(null);
  const choose = (id: FoodId, button: HTMLButtonElement) => {
    opener.current = button;
    setChosen(id);
  };
  const close = () => {
    setChosen(null);
    opener.current?.focus();
  };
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
  // Null without the stock module, in a loop and with no ingredients: then there is no In stock column.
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
  // What is missing inside a dish isn't among this recipe's own ingredients, so its names are read apart.
  const missingIds = [...new Set((check.data?.lines ?? []).flatMap((line) => (line.status === "stocked" ? (line.made_from?.missing ?? []) : [])))].sort();
  const missingFoods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: missingIds } }), enabled: missingIds.length > 0 });
  const missingName = (id: FoodId) => {
    const food = (missingFoods.data ?? []).find((other) => other.food.id === id);
    return food === undefined ? "…" : nameOf(food);
  };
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

  const chosenView = chosen === null ? undefined : foods.get(chosen);
  // An edit can take the chosen ingredient out of the recipe; its panel stays open, still under its name.
  const chosenName = chosenView === undefined ? "" : nameOf(chosenView);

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
      {bad ? null : <PastDateWarning t={t} locale={locale} entries={reliedOn(plan.data)} />}
      {/* Two columns by the room the recipe has, not the window's width: the food's panel takes some of it. */}
      <div className="@container">
      <div className="grid items-start gap-4 @min-[44rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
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
                  {stock === null ? null : <th scope="col" className="hidden border-y px-4 py-2 text-start font-medium md:table-cell">{t("column_in_stock")}</th>}
                </tr>
              </thead>
              <tbody className="[&>tr:last-child>td]:border-b-0">
                {lines.map((line) => {
                  const found = stock?.get(line.row.id);
                  const measure = line.view?.food.measure ?? "g";
                  // A box that can't be read says nothing about stock either.
                  const said = stock === null ? null : bad || found === undefined ? <span className="text-muted-foreground">{"–"}</span> : (
                    <InStock t={t} locale={locale} line={found} optional={line.row.optional} measure={measure} nameOf={missingName} />
                  );
                  return (
                    <tr key={line.row.id} className={line.row.food_id === chosen ? "bg-muted" : undefined}>
                      <td className="border-b px-4 py-2.5">
                        <FoodName line={line} chosen={chosen} onChoose={choose} className="flex font-medium" />
                        {[...ingredientNotes(t, line.row, line.view), ...(found?.status === "stocked" && found.frozen > 0 ? [t("in_freezer", { amount: amountText(found.frozen, measure, locale) })] : [])].map((note) => (
                          <span key={note} className="block text-muted-foreground break-words">{note}</span>
                        ))}
                      </td>
                      <td className="border-b px-4 py-2.5 text-end">
                        <span className="whitespace-nowrap">{line.amount}</span>
                        {/* A phone has no room for a third column: what is in stock goes under the amount. */}
                        {said === null ? null : <div className="mt-1 flex justify-end text-start text-xs md:hidden">{said}</div>}
                      </td>
                      {said === null ? null : <td className="hidden border-b px-4 py-2.5 md:table-cell">{said}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {check.isError || plan.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4">
              <p role="alert" className="text-sm text-destructive">{t("stock_failed")}</p>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void check.refetch(); if (plan.isError) { void plan.refetch(); } }}>{t("retry")}</Button>
            </div>
          ) : check.data && !bad ? (
            <p className="border-t p-4 text-sm">{check.data.missing.length === 0 ? t("all_in_stock") : t("foods_missing", { count: check.data.missing.length })}</p>
          ) : null}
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
                            <FoodName line={line} chosen={chosen} onChoose={choose} className="min-w-0" />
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
      </div>
    </section>
  );

  // A form of its own for each food: what was typed for one never shows under another's name.
  const panel = chosen === null ? null : <FoodPanels key={chosen} t={t} foodId={chosen} food={props.food} stock={props.stock} tab={tab} onTab={setTab} />;

  // One tree with the panel open or not, so the recipe (and what is typed in "Make about") stays as it is.
  return (
    <div className="flex flex-1 items-start">
      <div className="min-w-0 flex-1">{page}</div>
      {wide && chosen !== null ? (
        <aside className="sticky top-0 flex h-dvh w-[25rem] shrink-0 flex-col overflow-y-auto border-s bg-background text-sm" aria-label={chosenName}>
          <div className="flex items-start justify-between gap-2 border-b p-4">
            <h2 className="text-base font-medium break-words"><bdi>{chosenName}</bdi></h2>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("food_close")} onClick={close}>
              <X aria-hidden="true" />
            </Button>
          </div>
          {panel}
        </aside>
      ) : null}
      {!wide && chosen !== null ? (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) { setChosen(null); } }}>
          {/* Focus goes to the sheet itself, so opening it doesn't bring up a phone's keyboard. */}
          <DialogContent aria-describedby={undefined} onOpenAutoFocus={focusItself} closeLabel={t("food_close")} className="top-0 start-auto end-0 flex h-dvh max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-y-auto rounded-none p-0 sm:max-w-full md:max-w-[25rem] rtl:translate-x-0">
            <DialogTitle className="border-b p-4 pe-12 break-words"><bdi>{chosenName}</bdi></DialogTitle>
            {panel}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** The food's stock, then the food itself, one tab each. Both stay as they are while the other shows, so nothing typed is lost by looking. */
function FoodPanels(props: { t: RecipesMessages; foodId: FoodId; tab: PanelTab; onTab: (tab: PanelTab) => void } & Panels) {
  const { t, foodId, stock } = props;
  if (stock === undefined) {
    return <div>{props.food(foodId)}</div>;
  }
  return (
    <Tabs value={props.tab} onValueChange={(value) => { props.onTab(value === "stock" ? "stock" : "food"); }} className="gap-0">
      <TabsList className="mx-4 mt-3 w-auto self-stretch group-data-horizontal/tabs:h-9 max-md:group-data-horizontal/tabs:h-11">
        <TabsTrigger value="stock">{t("tab_stock")}</TabsTrigger>
        <TabsTrigger value="food">{t("tab_food")}</TabsTrigger>
      </TabsList>
      <TabsContent value="stock" forceMount hidden={props.tab !== "stock"} className="pt-1">{stock(foodId)}</TabsContent>
      <TabsContent value="food" forceMount hidden={props.tab !== "food"}>{props.food(foodId)}</TabsContent>
    </Tabs>
  );
}

function focusItself(event: Event) {
  event.preventDefault();
  if (event.target instanceof HTMLElement) {
    event.target.focus();
  }
}

/** An ingredient's food, which opens it (E1). Underlined only lightly, so a list of them still reads as a list. */
function FoodName(props: { line: Shown; chosen: FoodId | null; onChoose: (id: FoodId, button: HTMLButtonElement) => void; className: string }) {
  const { line } = props;
  return (
    <button
      type="button"
      aria-expanded={line.row.food_id === props.chosen}
      className={`${props.className} items-center text-start break-words underline decoration-muted-foreground/50 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11`}
      onClick={(event) => { props.onChoose(line.row.food_id, event.currentTarget); }}
    >
      {line.name}
    </button>
  );
}

/** E8: "have 300 g of 500 g", and for a dish there isn't enough of, whether the rest can be made. */
function InStock(props: { t: RecipesMessages; locale: Locale; line: LineStockWire; optional: boolean; measure: "g" | "ml"; nameOf: (id: FoodId) => string }) {
  const { t, locale, line, measure } = props;
  if (line.status === "not_stocked") {
    return <Said ok>{t("not_stocked")}</Said>;
  }
  const short = line.have < line.need;
  // Rounded as scaled amounts are, unless that would make two different amounts read the same.
  const rounded = (value: number) => scaledText(value, measure, locale);
  const exact = short && rounded(line.have) === rounded(line.need);
  const text = (value: number) => (exact ? amountText(value, measure, locale) : rounded(value));
  const made = short ? line.made_from : null;
  const none = line.in_stock === 0;
  const names = made === null ? "" : namesText(made.missing.map(props.nameOf), locale);
  return (
    <Said ok={!short || (made !== null && made.missing.length === 0)} optional={props.optional && short}>
      {!short ? t("have", { amount: text(line.in_stock) }) : none ? t("none_in_stock") : t("have_of", { have: text(line.have), need: text(line.need) })}
      {made === null ? null : (
        <span className="block font-normal text-muted-foreground">
          {made.missing.length === 0 ? t(none ? "it_can_be_made" : "rest_can_be_made") : t(none ? "it_missing" : "rest_missing", { names })}
        </span>
      )}
    </Said>
  );
}

/** A tick for what is there, a warning for what isn't; an optional ingredient that isn't there gets neither, as it stops nothing. */
function Said(props: { ok: boolean; optional?: boolean; children: ReactNode }) {
  const quiet = props.ok || props.optional === true;
  return (
    <span className={`flex items-start gap-1.5 ${quiet ? "text-muted-foreground" : "font-medium"}`}>
      {props.optional === true ? <span className="size-4 shrink-0" aria-hidden="true" /> : props.ok ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 break-words">{props.children}</span>
    </span>
  );
}
