"use client";
// D7a, E8a: food past its date. A warning when a batch relies on it, and, before cooking, the question whether to
// use each such package. Nothing is picked beforehand: whether old food is still good is for the person to say.
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import type { CookPlanWire, MealPlanWire, PlannedPackageWire } from "@gramstock/recipes-contract/wire";
import type { FoodId, PackageId, RecipeId } from "@gramstock/shared/ids";
import { AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { clearAnswers, readAnswers, saveAnswers, type Answers } from "./date-answers.ts";
import { useFoodName } from "./foods.ts";
import { dateText, scaledText } from "./format.ts";
import type { Locale, RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6";

export const pastOf = (plan: MealPlanWire | undefined): PlannedPackageWire[] => (plan?.stock?.packages ?? []).filter((entry) => entry.past !== null);

/** The packages past their date that the recipe relies on: an optional ingredient stops nothing (E8a). */
export const reliedOn = (plan: CookPlanWire | undefined): PlannedPackageWire[] => pastOf(plan).filter((entry) => !entry.optional);

/** The names and measures of these foods; "…" until they are read. */
function useFoods(ids: readonly FoodId[], locale: Locale) {
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const wanted = [...new Set(ids)].sort();
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: wanted } }), enabled: wanted.length > 0, placeholderData: keepPreviousData });
  const find = (id: FoodId) => (foods.data ?? []).find((view) => view.food.id === id);
  return {
    name: (id: FoodId) => {
      const food = find(id);
      return food === undefined ? "…" : nameOf(food);
    },
    measure: (id: FoodId) => find(id)?.food.measure ?? "g",
  };
}

/** "overdue, best before 28 Feb 2026: check it." */
function meaning(t: RecipesMessages, locale: Locale, entry: PlannedPackageWire): string {
  const read = entry.package.date === null ? "" : dateText(entry.package.date, locale);
  // C11: a date worked out from a shelf life says so.
  const date = entry.package.date_origin === "default" ? t("date_estimated", { date: read }) : read;
  switch (entry.past) {
    case "expired":
      return t("past_expired", { date });
    case "overdue":
      return t("past_overdue", { date });
    case null:
      return t("past_unknown", { date });
  }
}

/** E8a: names each food past its date that the batch uses. */
export function PastDateWarning(props: { t: RecipesMessages; locale: Locale; entries: readonly PlannedPackageWire[] }) {
  const { t, locale, entries } = props;
  const foods = useFoods(entries.map((entry) => entry.package.product_id), locale);
  const titleId = useId();
  if (entries.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={titleId} className="flex gap-2 rounded-lg border border-destructive/50 bg-card px-3 py-2.5 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0">
        <AlertTitle id={titleId}>{t("past_warning")}</AlertTitle>
        <ul>
          {entries.map((entry) => (
            <li key={entry.package.id} className="break-words"><span className="font-medium"><bdi>{foods.name(entry.package.product_id)}</bdi></span>{` – ${meaning(t, locale, entry)}`}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** What has been answered about old packages, kept under `key` while the tab is open. */
function useAnswers(key: string) {
  const [answers, setAnswers] = useState<Answers>(() => readAnswers(key));
  const change = (next: Answers) => {
    saveAnswers(key, next);
    setAnswers(next);
  };
  return { answers, change, forget: () => { clearAnswers(key); } };
}

/**
 * A plan with what has been answered about old packages. `state` is "ready" once nothing is left to ask; "asking" while
 * a package needs an answer, and "short" when one was refused and there isn't enough without it.
 */
function gateOf<Plan extends MealPlanWire>(plan: UseQueryResult<Plan>, make: number | null, { answers, change, forget }: ReturnType<typeof useAnswers>) {
  const pending = pastOf(plan.data).filter((entry) => !answers.use.includes(entry.package.id) && !answers.leave.includes(entry.package.id));
  const wentAhead = answers.ahead !== null && answers.ahead.make === make;
  const short = answers.leave.length > 0 && !wentAhead ? (plan.data?.stock?.shortfalls ?? []) : [];
  const settling = plan.isPlaceholderData;
  return {
    plan,
    wentAhead,
    /** The old packages the plan takes from, all of them agreed to once the state is "ready". */
    past: pastOf(plan.data),
    use: answers.use,
    leave: answers.leave,
    pending,
    short,
    settling,
    state: settling || pending.length > 0 ? ("asking" as const) : short.length > 0 ? ("short" as const) : ("ready" as const),
    answer: (use: readonly PackageId[], leave: readonly PackageId[]) => { change({ ...answers, use: [...answers.use, ...use], leave: [...answers.leave, ...leave] }); },
    goAhead: () => { change({ ...answers, ahead: { make } }); },
    forget,
  };
}

/** The plan of a cook of a recipe. */
export function useAnsweredPlan(recipeId: RecipeId, make: number | null, enabled = true) {
  const api = useRecipesApi();
  const answered = useAnswers(recipeId);
  const plan = useQuery({
    ...api.recipes.planCook.queryOptions({ input: { id: recipeId, target_g: make, without: answered.answers.leave } }),
    enabled,
    // The plan with fewer packages takes the old one's place, so that nothing typed is lost meanwhile.
    placeholderData: keepPreviousData,
    retry: false,
  });
  return gateOf(plan, make, answered);
}

/** The plan of a meal without a recipe, before any food is named; `key` is the meal's own. */
export function useAnsweredMeal(key: string) {
  const api = useRecipesApi();
  const answered = useAnswers(key);
  const plan = useQuery({ ...api.recipes.planMeal.queryOptions({ input: { used: [], without: answered.answers.leave } }), placeholderData: keepPreviousData, retry: false });
  return gateOf(plan, null, answered);
}
export type AnsweredPlan = ReturnType<typeof gateOf<MealPlanWire>>;

/** What is shown in place of cook mode or the confirmation until every old package is answered for. */
export function PastDateQuestions(props: { t: RecipesMessages; locale: Locale; name: string; back: string; gate: AnsweredPlan }) {
  const { t, locale, gate } = props;
  const [chosen, setChosen] = useState<ReadonlyMap<PackageId, boolean>>(new Map());
  const [submitted, setSubmitted] = useState(false);
  const group = useId();
  const foods = useFoods([...gate.pending.map((entry) => entry.package.product_id), ...gate.short.map((entry) => entry.food_id)], locale);
  const backLink = (
    <Button asChild variant="outline" className="h-11 px-4">
      <a href={props.back} onClick={gate.forget}>{t("past_back")}</a>
    </Button>
  );
  if (gate.settling) {
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-40 w-full" />
      </section>
    );
  }
  if (gate.state === "short") {
    return (
      <section className={PAGE}>
        <h1 className="text-2xl font-semibold break-words">{t("past_title", { name: props.name })}</h1>
        <p className="text-sm">{t("past_short")}</p>
        <ul className="flex flex-col divide-y rounded-xl border text-sm">
          {gate.short.map((entry) => (
            <li key={entry.food_id} className="flex justify-between gap-3 px-4 py-3">
              <span className="min-w-0 font-medium break-words"><bdi>{foods.name(entry.food_id)}</bdi></span>
              <span className="whitespace-nowrap">{scaledText(entry.amount, foods.measure(entry.food_id), locale)}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="h-11 px-4" onClick={gate.goAhead}>{t("past_anyway")}</Button>
          {backLink}
        </div>
      </section>
    );
  }
  const unanswered = (id: PackageId) => submitted && !chosen.has(id);
  return (
    <form
      className={PAGE}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const ids = gate.pending.map((entry) => entry.package.id);
        if (ids.some((id) => !chosen.has(id))) {
          setSubmitted(true);
          return;
        }
        setSubmitted(false);
        gate.answer(ids.filter((id) => chosen.get(id) === true), ids.filter((id) => chosen.get(id) === false));
      }}
    >
      <h1 className="text-2xl font-semibold break-words">{t("past_title", { name: props.name })}</h1>
      <p className="text-sm text-muted-foreground">{t("past_intro")}</p>
      {gate.pending.map((entry) => {
        const { id, product_id } = entry.package;
        return (
          <fieldset key={id} className="flex flex-col gap-1 rounded-xl border p-4 text-sm" aria-describedby={`${group}-${id}`}>
            <legend className="sr-only">{foods.name(product_id)}</legend>
            <p className="text-base font-medium break-words" aria-hidden="true"><bdi>{foods.name(product_id)}</bdi></p>
            <div id={`${group}-${id}`}>
              <p className="first-letter:uppercase">{meaning(t, locale, entry)}</p>
              <p className="text-muted-foreground">
                {t(entry.optional ? "past_amount_optional" : "past_amount", { amount: scaledText(entry.amount, foods.measure(product_id), locale) })}
              </p>
            </div>
            <div className="flex flex-wrap gap-x-6">
              {([true, false] as const).map((use) => (
                <label key={String(use)} className="flex min-h-11 cursor-pointer items-center gap-2">
                  <input type="radio" name={`${group}-${id}`} className="size-5 accent-primary" checked={chosen.get(id) === use} onChange={() => { setChosen((current) => new Map(current).set(id, use)); }} />
                  {t(use ? "past_use" : "past_leave")}
                </label>
              ))}
            </div>
            {unanswered(id) ? <p role="alert" className="text-destructive">{t("past_choose")}</p> : null}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap justify-end gap-2">
        {backLink}
        <Button type="submit" className="h-11 px-4">{t("past_continue")}</Button>
      </div>
    </form>
  );
}
