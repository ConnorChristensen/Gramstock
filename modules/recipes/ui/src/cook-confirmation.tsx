"use client";
// F8: what a cooked batch takes out of stock, package by package and changeable, how much was made and eaten, and
// the leftovers (D12). Nothing changes until "Save as cooked". The cook's ID and the leftovers' package ID are kept
// while the screen is open, so sending it twice cooks once (ERD rule 6.8).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { CookRequest } from "@gramstock/recipes-contract/inputs";
import type { CookPlanWire, PlannedPackageWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { CookId, newId, PackageId, RecipeId, type FoodId, type PersonId, type PlanEntryId } from "@gramstock/shared/ids";
import type { PersonColour } from "@gramstock/shared/person-colour";
import { parsePrintedDate, PrintedDateError, type PrintedDateErrorCode } from "@gramstock/shared/printed-date";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { afterwards, amountFromZero, defaultDate, difference, printedDateText, type Afterwards, type Leftovers } from "./cook-model.ts";
import { clearTicks } from "./cook-ticks.ts";
import { errorMessage, recipesErrorOf } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import { amountText, dateText, numberText } from "./format.ts";
import { PastDateQuestions, PastDateWarning, useAnsweredPlan, type AnsweredPlan } from "./past-dates.tsx";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";

export interface CookConfirmationProps {
  readonly locale: Locale;
  readonly recipeId: string;
  /** The finished weight that was made for, from "Make about"; null for the recipe's own. */
  readonly make: string | null;
  /** Called once the cook is saved. */
  readonly onSaved: (recipeId: RecipeId) => void;
  /** The planned meal being cooked: it asks who ate in place of one "Eaten now" amount. */
  readonly meal?: CookedMeal;
}

/** A planned meal as the shell hands it over: everyone in the household, with what each was planned to eat. */
export interface CookedMeal {
  readonly entry_id: PlanEntryId;
  readonly eaters: readonly { readonly person_id: PersonId; readonly name: string; readonly colour: PersonColour; readonly grams: number | null }[];
  /** Where leaving the screen goes. */
  readonly back: string;
}

export function CookConfirmation(props: CookConfirmationProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeId.safeParse(props.recipeId);
  const make = props.make === null ? null : amountFromZero(props.make);
  return id.success ? <Loader {...props} t={t} id={id.data} target={make === 0 ? null : make} /> : <Failed t={t} back="/recipes" message={t("recipe_missing")} />;
}

function Back(props: { href: string; onLeave?: () => void; children: ReactNode }) {
  return (
    <a href={props.href} onClick={props.onLeave} className="inline-flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground">
      <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
      {props.children}
    </a>
  );
}

function Failed(props: { t: RecipesMessages; back: string; message: string; retry?: () => void }) {
  return (
    <section className={PAGE}>
      <Back href={props.back}>{props.t("title")}</Back>
      <Alert variant="destructive">
        <AlertDescription>{props.message}</AlertDescription>
      </Alert>
      {props.retry === undefined ? null : <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={props.retry}>{props.t("retry")}</Button>}
    </section>
  );
}

function Loader(props: CookConfirmationProps & { t: RecipesMessages; id: RecipeId; target: number | null }) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const gate = useAnsweredPlan(props.id, props.target);
  const { plan } = gate;
  // Shown once, the form stays under a question that turns up later, so that nothing typed is lost.
  const [opened, setOpened] = useState(false);
  const [saved, setSaved] = useState(false);
  const asking = !saved && gate.state !== "ready";
  if (!opened && plan.data !== undefined && !asking) {
    setOpened(true);
  }
  const stock = plan.data?.stock ?? null;
  const ids = [
    ...new Set<FoodId>([
      ...(stock?.packages ?? []).flatMap((entry) => [entry.package.product_id, ...(entry.for_food === null ? [] : [entry.for_food]), ...(entry.for_dish === null ? [] : [entry.for_dish])]),
      ...(stock?.nothing ?? []).flatMap((entry) => [entry.food_id, ...(entry.for_dish === null ? [] : [entry.for_dish])]),
    ]),
  ].sort();
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0, placeholderData: keepPreviousData });
  const back = props.meal?.back ?? `/recipes/${props.id}`;
  // Only a read that never succeeded takes the screen away: what was typed stays while a refetch fails.
  const failed = [recipe, plan, foods].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    const refusal = recipesErrorOf(failed.error);
    const message = refusal === null ? t("recipe_failed") : errorMessage(t, failed.error, { recipe: () => "…", food: () => "…" });
    return <Failed t={t} back={back} message={message} retry={() => { void failed.refetch(); }} />;
  }
  if (recipe.data === undefined || plan.data === undefined || (ids.length > 0 && foods.data === undefined)) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }
  return (
    <>
      {asking ? <PastDateQuestions t={t} locale={props.locale} name={recipe.data.recipe.name} back={back} gate={gate} /> : null}
      {opened ? (
        <div hidden={asking} className={asking ? undefined : "contents"}>
          <Form {...props} view={recipe.data} plan={plan.data} gate={gate} foods={foods.data ?? []} replan={() => { void plan.refetch(); }} onCooked={() => { setSaved(true); }} />
        </div>
      ) : null}
    </>
  );
}

function Form(props: CookConfirmationProps & { t: RecipesMessages; id: RecipeId; view: RecipeViewWire; plan: CookPlanWire; gate: AnsweredPlan; foods: readonly FoodViewWire[]; replan: () => void; onCooked: () => void }) {
  const { t, locale, view, plan } = props;
  const api = useRecipesApi();
  const queries = useQueryClient();
  const nameOf = useFoodName(locale);
  const boxId = useId();
  const stock = plan.stock;
  const [cookId] = useState(() => newId(CookId));
  const [packageId] = useState(() => newId(PackageId));
  // What is typed; null shows what the plan says. A package's is dropped when the package itself changes.
  const [takes, setTakes] = useState<ReadonlyMap<string, string>>(new Map());
  const [typedMade, setMade] = useState<string | null>(null);
  const [eaten, setEaten] = useState("");
  const [askedFrozen, setFrozen] = useState<boolean | null>(null);
  const [typedDate, setDate] = useState<string | null>(null);
  const [saveWeight, setSaveWeight] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // What is typed in the "Who ate" boxes; a box not typed in shows what was planned.
  const [ate, setAte] = useState<ReadonlyMap<PersonId, string>>(new Map());
  const [failure, setFailure] = useState<unknown>(null);
  // A request that may or may not have arrived: sent again as it was, unless something is changed first.
  const [unanswered, setUnanswered] = useState<CookRequest | null>(null);
  const edited = () => { setUnanswered(null); };

  const cook = useMutation(
    api.recipes.cookRecipe.mutationOptions({
      onSuccess: async () => {
        props.onCooked();
        clearTicks(props.id);
        props.gate.forget();
        await queries.invalidateQueries();
        props.onSaved(props.id);
      },
      onError: (error) => {
        setFailure(error);
        if (recipesErrorOf(error) !== null) {
          setUnanswered(null);
          props.replan();
        }
      },
    }),
  );

  const foods = new Map<FoodId, FoodViewWire>(props.foods.map((food) => [food.food.id, food]));
  const foodName = (id: FoodId) => {
    const food = foods.get(id);
    return food === undefined ? "…" : nameOf(food);
  };
  const looseOf = (id: FoodId) => {
    const food = foods.get(id);
    return food?.kind === "product" && food.product.loose;
  };
  const measureOf = (id: FoodId): Measure => foods.get(id)?.food.measure ?? "g";

  const keyOf = (entry: PlannedPackageWire) => `${entry.package.id}@${entry.package.updated_at}`;
  const rows = (stock?.packages ?? []).map((entry) => {
    const text = takes.get(keyOf(entry)) ?? numberText(entry.amount, locale);
    const value = amountFromZero(text);
    const take = value !== null && value <= entry.package.remaining ? value : null;
    return { entry, text, take };
  });

  const madeText = typedMade ?? (plan.target_g === null ? "" : String(Math.round(plan.target_g)));
  const made = amountFromZero(madeText);
  const madeOk = made !== null && made > 0;
  // E2: offered while the weight is still an estimate, and only for a batch of the recipe's own size.
  const canSaveWeight = !view.recipe.no_cooking && (plan.finished.estimated || plan.finished.weight_g === null) && plan.target_g === plan.finished.weight_g;

  const leftovers: Leftovers | null = stock === null || stock.leftovers.not_stocked ? null : stock.leftovers;
  const meal = props.meal;
  // An empty box, or a 0, is someone who didn't eat.
  const eaters = (meal?.eaters ?? []).map((person) => {
    const text = ate.get(person.person_id) ?? (person.grams === null ? "" : numberText(person.grams, locale));
    return { person, text, grams: text.trim() === "" ? 0 : amountFromZero(text) };
  });
  // In thousandths, so that the sum is exact.
  const sum = eaters.some((row) => row.grams === null) ? null : eaters.reduce((total, row) => total + Math.round((row.grams ?? 0) * 1000), 0) / 1000;
  const eatenValue = meal === undefined ? amountFromZero(eaten) : sum;
  const left = leftovers !== null && madeOk && eatenValue !== null && eatenValue <= made ? difference(made, eatenValue) : null;
  const frozen = askedFrozen ?? leftovers?.usually_frozen ?? false;
  const worked = leftovers === null ? null : defaultDate(leftovers, frozen);
  const dated = leftovers !== null && leftovers.date_type !== "none";
  const dateText = typedDate ?? (worked === null || leftovers === null ? "" : printedDateText(worked.date, leftovers.date_order));
  const read = ((): { date: string | null; error: PrintedDateErrorCode | null } => {
    if (typedDate === null) {
      return { date: worked?.date ?? null, error: null };
    }
    if (typedDate.trim() === "" || leftovers === null) {
      return { date: null, error: null };
    }
    try {
      return { date: parsePrintedDate(typedDate, leftovers.date_order), error: null };
    } catch (error) {
      if (error instanceof PrintedDateError) {
        return { date: null, error: error.code };
      }
      throw error;
    }
  })();

  const keeps = left !== null && left > 0;
  const noDateType = keeps && leftovers?.date_type === null;
  const takesOk = rows.every((row) => row.take !== null);
  // Without a plan, what was eaten only matters for the leftovers.
  const eatenOk = (meal === undefined && leftovers === null) || (eatenValue !== null && made !== null && eatenValue <= made);
  const ready = madeOk && takesOk && eatenOk && !noDateType && (!keeps || !dated || read.date !== null);

  const send = () => {
    setSubmitted(true);
    setFailure(null);
    let request = unanswered;
    if (request === null) {
      if (!ready) {
        return;
      }
      request = {
        id: cookId,
        recipe_id: props.id,
        made_g: made,
        eaten_g: meal === undefined && leftovers === null ? 0 : (eatenValue ?? 0),
        meal: meal === undefined ? null : { entry_id: meal.entry_id, eaten: eaters.flatMap((row) => (row.grams === null || row.grams === 0 ? [] : [{ person_id: row.person.person_id, grams: row.grams }])) },
        save_finished_weight: canSaveWeight && saveWeight,
        deductions: rows.flatMap(({ entry, take }) => (take === null || take === 0 ? [] : [{ package_id: entry.package.id, amount: take, expected_updated_at: entry.package.updated_at }])),
        past_date_ok: rows.flatMap(({ entry, take }) => (take !== null && take > 0 && props.gate.use.includes(entry.package.id) ? [entry.package.id] : [])),
        shortfalls: stock?.shortfalls ?? [],
        leftovers: keeps ? { package_id: packageId, frozen, date: dated ? read.date : null, date_is_default: dated && typedDate === null } : null,
      };
      setUnanswered(request);
    }
    cook.mutate(request);
  };

  const names = { recipe: () => view.recipe.name, food: foodName };
  const dish = view.recipe.name;
  const madeError = submitted && !madeOk ? t("cooked_made_error") : null;
  const whoError = meal === undefined ? null : sum === null ? t("cooked_amount_error") : made !== null && made > 0 && sum > made ? t("refused_eaten") : null;
  const eatenError = eaten !== "" && eatenValue === null ? t("cooked_amount_error") : madeOk && eatenValue !== null && eatenValue > made ? t("refused_eaten") : submitted && eatenValue === null ? t("cooked_amount_error") : null;

  return (
    <form
      className="flex flex-1 flex-col"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <section className={`${PAGE} flex-1`}>
        <Back href={meal?.back ?? `/recipes/${props.id}`} onLeave={props.gate.forget}>{meal === undefined ? dish : t("cooked_back_plan")}</Back>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold break-words">{t("cooked_title", { name: dish })}</h1>
          <p className="text-sm text-muted-foreground">{t("cooked_required")}</p>
        </div>
        {failure === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(t, failure, names)}</AlertDescription>
          </Alert>
        )}
        <PastDateWarning t={t} locale={locale} entries={props.gate.past} />
        <div className="@container">
          <div className={`grid items-start gap-6 ${stock === null ? "" : "@min-[48rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"}`}>
            {stock === null ? null : (
              <div className="flex min-w-0 flex-col gap-3">
                <h2 className="font-medium">{t("cooked_takes")}</h2>
                <p className="text-sm text-muted-foreground">{t("cooked_takes_hint")}</p>
                {rows.length === 0 && stock.nothing.length === 0 ? (
                  <p className="rounded-xl border p-4 text-sm">{t("cooked_takes_nothing")}</p>
                ) : (
                  <ul className="flex flex-col divide-y rounded-xl border">
                    <li className="hidden gap-3 px-4 py-2 text-sm font-medium sm:grid sm:grid-cols-[minmax(0,1fr)_6rem_8rem_8rem]" aria-hidden="true">
                      <span>{t("cooked_column_package")}</span>
                      <span className="text-end">{t("cooked_column_now")}</span>
                      <span className="text-end">{t("cooked_column_take")}</span>
                      <span>{t("cooked_column_after")}</span>
                    </li>
                    {rows.map(({ entry, text, take }) => {
                      const product = entry.package.product_id;
                      const measure = measureOf(product);
                      const name = foodName(product);
                      return (
                        <Row
                          key={entry.package.id}
                          t={t}
                          name={name}
                          detail={packageDetail(t, locale, entry, looseOf(product), foodName)}
                          now={amountText(entry.package.remaining, measure, locale)}
                          take={
                            <AmountBox
                              label={t("cooked_take_label", { name })}
                              unit={measure}
                              value={text}
                              invalid={take === null}
                              onChange={(value) => {
                                edited();
                                setTakes((current) => new Map(current).set(keyOf(entry), value));
                              }}
                            />
                          }
                          after={take === null ? <span role="alert" className="text-destructive">{t("cooked_take_error", { most: amountText(entry.package.remaining, measure, locale) })}</span> : afterText(t, locale, afterwards(entry, take, looseOf(product)), measure)}
                        />
                      );
                    })}
                    {stock.nothing.map((entry) => {
                      const measure = measureOf(entry.food_id);
                      return (
                        <Row
                          key={entry.food_id}
                          t={t}
                          name={foodName(entry.food_id)}
                          detail={sentence([entry.for_dish === null ? null : t("cooked_for_dish", { name: foodName(entry.for_dish) }), t(looseOf(entry.food_id) ? "cooked_loose_none" : "cooked_none_in_stock")], locale)}
                          now={amountText(0, measure, locale)}
                          take={<span className="block text-end">{t("cooked_take_none")}</span>}
                          after={t("cooked_no_change")}
                        />
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
            <div className="flex w-full max-w-md min-w-0 flex-col gap-5">
              <div className="flex flex-col gap-1.5 text-sm">
                <label htmlFor={`${boxId}-made`} className="font-medium">{t("cooked_made_label")}<span aria-hidden="true">{" *"}</span></label>
                <AmountBox id={`${boxId}-made`} unit="g" value={madeText} invalid={madeError !== null} onChange={(value) => { edited(); setMade(value); }} />
                <p className="text-muted-foreground">{t("cooked_made_hint")}</p>
                {madeError === null ? null : <p role="alert" className="text-destructive">{madeError}</p>}
                {canSaveWeight ? (
                  <label className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" className="size-4 accent-primary" checked={saveWeight} onChange={(event) => { edited(); setSaveWeight(event.target.checked); }} />
                    {t("cooked_save_weight")}
                  </label>
                ) : null}
              </div>
              {meal === undefined ? null : (
                <fieldset className="flex flex-col gap-1.5 text-sm">
                  <legend className="mb-1 font-medium">{t("cooked_who")}</legend>
                  <p className="text-muted-foreground">{t("cooked_who_hint")}</p>
                  <ul className="flex flex-col divide-y rounded-xl border">
                    {eaters.map(({ person, text, grams }) => (
                      <li key={person.person_id} className="flex items-center gap-3 px-3 py-2">
                        <PersonMark name={person.name} colour={person.colour} className="size-7 text-xs" />
                        <span className="min-w-0 flex-1 truncate font-medium"><bdi>{person.name}</bdi></span>
                        <AmountBox label={t("cooked_who_label", { name: person.name })} unit="g" value={text} invalid={grams === null} onChange={(value) => { edited(); setAte((current) => new Map(current).set(person.person_id, value)); }} />
                      </li>
                    ))}
                  </ul>
                  {whoError === null ? null : <p role="alert" className="text-destructive">{whoError}</p>}
                </fieldset>
              )}
              {meal !== undefined || leftovers === null ? null : (
                <div className="flex flex-col gap-1.5 text-sm">
                  <label htmlFor={`${boxId}-eaten`} className="font-medium">{t("cooked_eaten_label")}<span aria-hidden="true">{" *"}</span></label>
                  <AmountBox id={`${boxId}-eaten`} unit="g" value={eaten} invalid={eatenError !== null} onChange={(value) => { edited(); setEaten(value); }} />
                  <p className="text-muted-foreground">{t("cooked_eaten_hint")}</p>
                  {eatenError === null ? null : <p role="alert" className="text-destructive">{eatenError}</p>}
                </div>
              )}
              {leftovers === null || !keeps ? null : (
                <div className="flex flex-col gap-3 rounded-xl border p-4 text-sm">
                  <h2 className="text-base font-medium">{t("cooked_leftovers")}</h2>
                  <p className="text-muted-foreground">{t("cooked_leftovers_amount", { amount: amountText(left, "g", locale), name: dish })}</p>
                  {leftovers.date_type === null ? (
                    <p role="alert" className="text-destructive">
                      {t("cooked_no_date_type", { name: dish })}{" "}
                      {/* In a new tab, so what is typed here stays. */}
                      <a href={`/foods/${view.recipe.output_food_id}`} target="_blank" rel="noreferrer" className="underline">{t("cooked_set_date_type")}</a>
                    </p>
                  ) : (
                    <>
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" className="size-4 accent-primary" checked={frozen} onChange={(event) => { edited(); setFrozen(event.target.checked); }} />
                        {t("cooked_freezer")}
                      </label>
                      {!dated ? null : (
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor={`${boxId}-date`} className="font-medium">{t(leftovers.date_type === "use_by" ? "cooked_use_by" : "cooked_best_before")}<span aria-hidden="true">{" *"}</span></label>
                          <Input id={`${boxId}-date`} inputMode="numeric" className="h-11" aria-required="true" value={dateText} onChange={(event) => { edited(); setDate(event.target.value); }} />
                          <p className={read.error === null || read.error === "wrong_length" ? "text-muted-foreground" : "text-destructive"} role={submitted && read.date === null ? "alert" : undefined}>
                            {read.error !== null ? t(`cooked_date_error_${read.error}`) : read.date === null ? (submitted ? t("cooked_date_missing") : null) : t("cooked_date_reads", { date: fullDate(read.date, locale) })}
                            {typedDate === null && worked !== null ? ` ${t(frozen ? "cooked_date_from_frozen" : "cooked_date_from_sealed", { days: worked.days })}` : null}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
      <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-between gap-3 border-t bg-background p-4 md:bottom-0 md:px-6">
        <p className="text-sm text-muted-foreground">{t(stock === null ? "cooked_footer_no_stock" : "cooked_footer")}</p>
        <div className="ms-auto flex gap-2">
          <Button asChild variant="outline" className="h-11 px-4">
            <a href={meal?.back ?? `/recipes/${props.id}`} onClick={props.gate.forget}>{t("cancel")}</a>
          </Button>
          <Button type="submit" className="h-11 px-4" disabled={cook.isPending || cook.isSuccess}>
            <Check className="size-4" aria-hidden="true" />
            {t(cook.isPending ? "saving" : "cooked_save")}
          </Button>
        </div>
      </div>
    </form>
  );
}

function AmountBox(props: { id?: string; label?: string; unit: Measure; value: string; invalid: boolean; onChange: (value: string) => void }) {
  return (
    <div className="relative w-32">
      <Input id={props.id} className="h-11 pe-9 text-end" inputMode="decimal" aria-label={props.label} aria-invalid={props.invalid} value={props.value} onChange={(event) => { props.onChange(event.target.value); }} />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">{props.unit}</span>
    </div>
  );
}

/** One package: a line of a table on a wide screen, and on a phone its name with the three values under it. */
function Row(props: { t: RecipesMessages; name: string; detail: string; now: string; take: ReactNode; after: ReactNode }) {
  const label = "text-xs text-muted-foreground sm:hidden";
  return (
    <li className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_6rem_8rem_8rem]">
      <div className="col-span-3 min-w-0 sm:col-span-1">
        <p className="font-medium break-words"><bdi>{props.name}</bdi></p>
        <p className="text-muted-foreground">{props.detail}</p>
      </div>
      <div className="sm:text-end">
        <span className={`block ${label}`}>{props.t("cooked_column_now")}</span>
        <span className="whitespace-nowrap">{props.now}</span>
      </div>
      <div className="flex flex-col sm:items-end">
        <span className={label}>{props.t("cooked_column_take")}</span>
        {props.take}
      </div>
      <div className="min-w-0 break-words text-muted-foreground">
        <span className={`block ${label}`}>{props.t("cooked_column_after")}</span>
        {props.after}
      </div>
    </li>
  );
}

function fullDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** "Sealed, best before 5 May 2028", "Opened, frozen", "For Test Sauce, loose". */
function packageDetail(t: RecipesMessages, locale: string, entry: PlannedPackageWire, loose: boolean, foodName: (id: FoodId) => string): string {
  const { package: row, date_type, for_food, for_dish } = entry;
  const date = row.date === null ? null : dateText(row.date, locale);
  return sentence(
    [
      for_food === null ? null : t("cooked_for_food", { name: foodName(for_food) }),
      for_dish === null ? null : t("cooked_for_dish", { name: foodName(for_dish) }),
      t(loose ? "cooked_loose" : row.opened_at === null ? "cooked_sealed" : "cooked_opened"),
      row.frozen ? t("cooked_frozen") : date === null || date_type === null || date_type === "none" ? null : t(date_type === "use_by" ? "cooked_detail_use_by" : "cooked_detail_best_before", { date }),
    ],
    locale,
  );
}

/** The parts there are, after one another, with a capital to begin with. */
function sentence(parts: readonly (string | null)[], locale: string): string {
  const text = parts.filter((part) => part !== null).join(", ");
  return text.slice(0, 1).toLocaleUpperCase(locale) + text.slice(1);
}

function afterText(t: RecipesMessages, locale: string, after: Afterwards, measure: Measure): string {
  switch (after.kind) {
    case "no_change":
      return t("cooked_no_change");
    case "used_up":
      return t("cooked_used_up");
    case "left":
      return t("cooked_left", { amount: amountText(after.amount, measure, locale) });
    case "opened_left":
      return t("cooked_opened_left", { amount: amountText(after.amount, measure, locale) });
  }
}
