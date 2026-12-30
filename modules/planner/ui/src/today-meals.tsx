"use client";
// Today's meals on Home (H1): each with everyone's portion in grams, whose batch it is, what stock is missing and, for a
// meal to cook, "Cooked", which opens Log a meal. It shows no nutrition: balance is judged over the week, on the plan.
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, Check, CookingPot, Plus } from "lucide-react";
import { useMemo } from "react";
import type { MealWire } from "@gramstock/planner-contract/wire";
import type { PersonId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@gramstock/ui/components/empty";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { usePlannerApi } from "./api.tsx";
import { useNames } from "./food-name.ts";
import { amountText, longWeekday } from "./format.ts";
import { convertHref, logHref } from "./meal-links.ts";
import { plannerMessages, type Locale, type PlannerMessages } from "./messages.ts";

export function TodayMeals(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => plannerMessages(locale), [locale]);
  const api = usePlannerApi();
  const names = useNames(locale);
  const week = useQuery(api.planner.getWeek.queryOptions({ input: { date: null } }));
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} }));
  const me = useQuery(api.identity.getMe.queryOptions());
  if (week.data === undefined || people.data === undefined || me.data === undefined) {
    return week.isError || people.isError || me.isError ? (
      <>
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void week.refetch(); void people.refetch(); void me.refetch(); }}>{t("retry")}</Button>
      </>
    ) : (
      <div role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  const { today, slots } = week.data;
  const meals = week.data.meals.filter((meal) => meal.date === today);
  if (meals.length === 0) {
    return (
      <Empty className="flex-none border border-dashed py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon"><CalendarPlus aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>{t("today_empty_title")}</EmptyTitle>
          <EmptyDescription>{t("today_empty_body")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild className="h-11 px-4">
            <a href={`/plan?date=${today}`}>
              <Plus aria-hidden="true" />
              {t("today_plan")}
            </a>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  const mine = me.data.id;
  // Your own portion first.
  const names_by_id = new Map(people.data.map((person) => [person.id, person.display_name]));
  const portionsOf = (meal: MealWire) => [...meal.portions].sort((a, b) => Number(b.person_id === mine) - Number(a.person_id === mine));
  const toCook = (meal: MealWire) => meal.kind === "cook" && !meal.done && meal.recipe_id !== null && !meal.label.deleted;
  // The next one to cook is the screen's main button.
  const next = meals.find(toCook)?.id;
  return (
    <ul className="flex flex-col gap-3">
      {meals.map((meal) => (
        <li key={meal.id} data-slot="today-meal" className="flex flex-col gap-3 rounded-xl border p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm text-muted-foreground"><bdi>{slots.find((slot) => slot.id === meal.slot_id)?.name}</bdi></p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={`text-base font-medium break-words ${meal.label.deleted ? "line-through" : ""}`}>
                {meal.recipe_id === null || meal.label.deleted ? (
                  <bdi>{names.meal(meal.label)}</bdi>
                ) : (
                  <a href={`/recipes/${meal.recipe_id}`} className="underline-offset-4 hover:underline"><bdi>{names.meal(meal.label)}</bdi></a>
                )}
              </h2>
              {meal.label.deleted ? <span className="sr-only">{t("deleted")}</span> : null}
              <Badges t={t} locale={locale} meal={meal} today={today} />
            </div>
            <p className="flex flex-wrap gap-x-4 text-sm">
              {portionsOf(meal).map((portion) => (
                <Portion key={portion.person_id} t={t} mine={mine} person={portion.person_id} name={names_by_id.get(portion.person_id)} amount={amountText(portion.grams, meal.label.measure, locale)} />
              ))}
            </p>
          </div>
          {meal.done ? (
            <p className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
              <Check className="size-4" aria-hidden="true" />
              {t(meal.kind === "cook" ? "today_cooked" : "today_eaten")}
            </p>
          ) : toCook(meal) && meal.recipe_id !== null ? (
            <Button asChild variant={meal.id === next ? "default" : "outline"} className="h-11 w-fit shrink-0 px-4">
              <a href={meal.unconverted || meal.unverified ? convertHref(meal, meal.recipe_id) : logHref(meal, meal.recipe_id)}>
                <CookingPot className="size-4" aria-hidden="true" />
                {t("cooked")}
              </a>
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Portion(props: { t: PlannerMessages; mine: PersonId; person: PersonId; name: string | undefined; amount: string }) {
  if (props.person === props.mine) {
    return <span className="font-medium">{props.t("today_yours", { amount: props.amount })}</span>;
  }
  return (
    <span className="text-muted-foreground">
      <bdi>{props.name}</bdi> {props.amount}
    </span>
  );
}

function Badges(props: { t: PlannerMessages; locale: string; meal: MealWire; today: string }) {
  const { t, meal } = props;
  const missing = meal.missing?.length ?? 0;
  return (
    <>
      {meal.kind !== "from_batch" || meal.batch_date === null ? null : (
        <Badge variant="outline">{meal.batch_date === props.today ? t("today_batch_today") : t("today_batch", { day: longWeekday(meal.batch_date, props.locale) })}</Badge>
      )}
      {meal.unconverted ? <Badge variant="outline">{t("unconverted_short")}</Badge> : null}
      {missing === 0 ? null : <Badge variant="outline">{t("missing", { count: missing })}</Badge>}
    </>
  );
}
