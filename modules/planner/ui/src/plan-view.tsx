"use client";
// The week plan (F1): the slots as rows and the days as columns; a phone shows one day at a time. It opens on the
// week of the household's today.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Apple, Check, ChevronLeft, ChevronRight, CircleSlash, CookingPot, Package, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { MealWire, WeekViewWire } from "@gramstock/planner-contract/wire";
import { addDays, LocalDate } from "@gramstock/shared/dates";
import { PersonId, PlanEntryId, RecipeId, RecipeTemplateId, type MealSlotId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { AddPanel, type Adding } from "./add-panel.tsx";
import { usePlannerApi } from "./api.tsx";
import { useNames } from "./food-name.ts";
import { amountText, longDay, shortDay, weekRange } from "./format.ts";
import { MealPanel } from "./meal-panel.tsx";
import { plannerMessages, type Locale, type PlannerMessages } from "./messages.ts";
import { NutritionRow } from "./nutrition-row.tsx";
import { useWeekNutrition } from "./nutrition.ts";
import { PersonSelect } from "./person-select.tsx";
import { SkippedLine, SkippedPanel } from "./skipped.tsx";
import { WeekSummary } from "./week-summary.tsx";

const PAGE = "flex w-full max-w-7xl flex-col gap-4 p-4 md:p-6";

/** `recipe` or `template` is one to plan, from "Add to plan" on its page; `date` a day whose week to open on; `meal` one of that week's to open. */
export function PlanView(props: { locale: Locale; recipe?: string | undefined; template?: string | undefined; date?: string | undefined; meal?: string | undefined }) {
  const { locale } = props;
  const t = useMemo(() => plannerMessages(locale), [locale]);
  const api = usePlannerApi();
  // A day of the week shown; null for today's.
  const [date, setDate] = useState<LocalDate | null>(() => LocalDate.safeParse(props.date).data ?? null);
  const week = useQuery({ ...api.planner.getWeek.queryOptions({ input: { date } }), placeholderData: keepPreviousData });
  if (week.data === undefined) {
    return (
      <section className={PAGE}>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        {week.isError ? (
          <>
            <Alert variant="destructive">
              <AlertDescription>{t("load_failed")}</AlertDescription>
            </Alert>
            <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void week.refetch(); }}>{t("retry")}</Button>
          </>
        ) : (
          <div role="status">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-64 w-full" />
          </div>
        )}
      </section>
    );
  }
  return <Week t={t} locale={locale} week={week.data} show={setDate} wanted={LocalDate.safeParse(props.date).data ?? null} recipe={RecipeId.safeParse(props.recipe).data ?? RecipeTemplateId.safeParse(props.template).data ?? null} meal={PlanEntryId.safeParse(props.meal).data ?? null} />;
}

/** The address without what opened a panel ("Add to plan", or a meal), so that reloading does not open it again. */
function forgetOpening(): void {
  if (window.location.search !== "") {
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }
}

function Week(props: { t: PlannerMessages; locale: string; week: WeekViewWire; wanted: LocalDate | null; show: (date: LocalDate) => void; recipe: RecipeId | RecipeTemplateId | null; meal: PlanEntryId | null }) {
  const { t, locale, week } = props;
  const api = usePlannerApi();
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} })).data ?? [];
  const days = Array.from({ length: 7 }, (_, index) => addDays(week.start, index));
  // The day a phone shows: the one tapped, else today, else the week's first.
  const [tapped, setTapped] = useState<LocalDate | null>(props.wanted);
  const day = tapped !== null && days.includes(tapped) ? tapped : days.includes(week.today) ? week.today : week.start;
  const [adding, setAdding] = useState<Adding | null>(() => {
    const [first] = week.slots;
    return props.recipe === null || first === undefined ? null : { date: week.today, slot: first.id, choose: true, recipe: props.recipe };
  });
  const [open, setOpen] = useState<PlanEntryId | null>(props.meal);
  const meal = week.meals.find((row) => row.id === open);
  /** F2a: who skips a slot of a day, of those still in the household. */
  const skippersOf = (date: LocalDate, slot: MealSlotId) => people.filter((person) => week.skips.some((skip) => skip.date === date && skip.slot_id === slot && skip.person_id === person.id));
  const [undoing, setUndoing] = useState<{ readonly date: LocalDate; readonly slot: MealSlotId } | null>(null);
  const undoingSlot = week.slots.find((slot) => slot.id === undoing?.slot);
  const undoable = undoing === null ? [] : skippersOf(undoing.date, undoing.slot);
  // Nutrition is there for those who have it on (A4), about those who do.
  const nutrition = useWeekNutrition(week.start);
  const me = useQuery(api.identity.getMe.queryOptions()).data;
  const trackers = people.filter((person) => nutrition.data?.person_ids.includes(person.id));
  const [chosen, setChosen] = useState<PersonId | null>(null);
  const one = trackers.find((person) => person.id === chosen) ?? null;
  const marked = one === null ? trackers : [one];
  const reader = nutrition.data?.reader;
  // The percentages are the reader's own, so the line is left out while someone else's plan is shown.
  const legend =
    reader === undefined || (one !== null && one.id !== me?.id) || nutrition.data?.days.every((row) => Object.keys(row.marks).length === 0) === true ? null : (
      <p className="text-xs text-muted-foreground">
        {t("legend", { near: reader.on_target_percent, close: reader.close_percent })}{" "}
        <a href="/settings?tab=personal" className="underline underline-offset-4">{t("change")}</a>
      </p>
    );
  const dayClass = (date: LocalDate) => (date === day ? "" : "max-md:hidden");
  return (
    <section className={PAGE}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex flex-wrap items-center gap-1">
          {trackers.length === 0 ? null : <PersonSelect t={t} people={trackers} value={one?.id ?? null} pick={setChosen} />}
          <Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("previous_week")} onClick={() => { props.show(addDays(week.start, -7)); }}>
            <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
          </Button>
          <h2 className="min-w-40 text-center text-sm font-medium" aria-live="polite">{weekRange(week.start, week.end, locale)}</h2>
          <Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("next_week")} onClick={() => { props.show(addDays(week.start, 7)); }}>
            <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {legend === null ? null : <div className="max-md:hidden">{legend}</div>}
      {nutrition.failed ? (
        <Alert variant="destructive">
          <AlertDescription>
            {t("nutrition_failed")}{" "}
            <button type="button" className="underline underline-offset-4" onClick={nutrition.retry}>{t("retry")}</button>
          </AlertDescription>
        </Alert>
      ) : null}
      <nav className="grid grid-cols-7 gap-1 md:hidden" aria-label={t("days")}>
        {days.map((date) => (
          <button key={date} type="button" aria-pressed={date === day} aria-label={longDay(date, locale)} className={`flex min-h-12 flex-col items-center justify-center rounded-lg border text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${date === day ? "border-foreground bg-foreground font-semibold text-background" : date === week.today ? "border-foreground" : ""}`} onClick={() => { setTapped(date); }}>
            {shortDay(date, locale)}
          </button>
        ))}
      </nav>
      <div className="flex flex-col gap-4 md:gap-0 md:overflow-x-auto md:rounded-xl md:border">
        <div className="grid min-w-3xl grid-cols-[minmax(5rem,7rem)_repeat(7,minmax(0,1fr))] border-b max-md:hidden" aria-hidden="true">
          <span />
          {days.map((date) => (
            <span key={date} className={`border-s p-2 text-sm ${date === week.today ? "bg-foreground font-semibold text-background" : "font-medium"}`}>
              {shortDay(date, locale)}
              {date === week.today ? <span className="block text-xs font-normal">{t("today")}</span> : null}
            </span>
          ))}
        </div>
        {week.slots.map((slot) => (
          <div key={slot.id} className="flex flex-col gap-2 md:grid md:min-w-3xl md:grid-cols-[minmax(5rem,7rem)_repeat(7,minmax(0,1fr))] md:gap-0 md:border-b md:last:border-b-0">
            <h3 className="text-sm font-semibold break-words md:p-2">{slot.name}</h3>
            {days.map((date) => (
              <div key={date} role="group" aria-label={`${longDay(date, locale)}, ${slot.name}`} className={`flex min-w-0 flex-col gap-1 md:min-h-20 md:border-s md:p-1 ${dayClass(date)}`}>
                {week.meals
                  .filter((row) => row.date === date && row.slot_id === slot.id && (one === null || row.portions.some((portion) => portion.person_id === one.id)))
                  .map((row) => (
                    <MealCard key={row.id} t={t} locale={locale} meal={row} people={people} only={one} past={date < week.today} open={() => { setOpen(row.id); }} />
                  ))}
                {skippersOf(date, slot.id).length === 0 || (one !== null && !skippersOf(date, slot.id).some((person) => person.id === one.id)) ? null : (
                  <SkippedLine t={t} locale={locale} skippers={one === null ? skippersOf(date, slot.id) : [one]} everyone={one !== null || skippersOf(date, slot.id).length === people.length} open={date < week.today ? null : () => { setUndoing({ date, slot: slot.id }); }} />
                )}
                {date < week.today || slot.archived_at !== null ? null : (
                  <Button type="button" variant="ghost" className="h-11 w-full border border-dashed text-muted-foreground" aria-label={t("add_to", { day: longDay(date, locale), slot: slot.name })} onClick={() => { setAdding({ date, slot: slot.id, choose: false, recipe: null }); }}>
                    <Plus aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        ))}
        {nutrition.data === undefined ? null : (
          <>
            <NutritionRow t={t} locale={locale} data={nutrition.data} days={days} people={marked} named={one === null} dayClass={dayClass} />
            <WeekSummary t={t} locale={locale} data={nutrition.data} end={week.end} people={marked} named={one === null} legend={legend} />
          </>
        )}
      </div>
      {adding === null ? null : (
        <AddPanel
          t={t}
          locale={locale}
          adding={adding}
          today={week.today}
          meals={week.meals}
          skips={week.skips}
          slots={week.slots.filter((slot) => slot.archived_at === null)}
          close={() => { setAdding(null); forgetOpening(); }}
          added={(date) => {
            setAdding(null);
            forgetOpening();
            setTapped(date);
            // Show the week it went into.
            if (!days.includes(date)) {
              props.show(date);
            }
          }}
        />
      )}
      {meal === undefined ? null : (
        <MealPanel
          key={meal.id}
          t={t}
          locale={locale}
          meal={meal}
          slots={week.slots}
          today={week.today}
          skippers={skippersOf(meal.date, meal.slot_id).map((person) => person.id)}
          elsewhere={week.meals.filter((row) => row.id !== meal.id && row.date === meal.date && row.slot_id === meal.slot_id).flatMap((row) => row.portions.map((portion) => portion.person_id))}
          close={() => { setOpen(null); forgetOpening(); }}
        />
      )}
      {undoing === null || undoingSlot === undefined || undoable.length === 0 ? null : <SkippedPanel t={t} locale={locale} date={undoing.date} slot={undoingSlot} skippers={undoable} close={() => { setUndoing(null); }} />}
    </section>
  );
}

const KIND_ICON = { cook: CookingPot, from_batch: Package, food: Apple };

function MealCard(props: { t: PlannerMessages; locale: string; meal: MealWire; people: readonly PersonRecord[]; only: PersonRecord | null; past: boolean; open: () => void }) {
  const { t, meal } = props;
  const names = useNames(props.locale);
  const eaters = meal.portions.flatMap((portion) => props.people.find((person) => person.id === portion.person_id) ?? []);
  const Icon = KIND_ICON[meal.kind];
  const kind = meal.kind === "cook" ? t("kind_cook") : meal.kind === "from_batch" ? t("kind_from_batch") : t("kind_food");
  const missing = meal.missing?.length ?? 0;
  return (
    <button type="button" data-slot="meal" className={`flex w-full min-w-0 flex-col gap-1 rounded-lg border bg-card p-2 text-start text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 ${props.past ? "opacity-60" : ""}`} onClick={props.open}>
      <span className="flex flex-wrap items-center gap-1">
        {props.only !== null ? null : (
          <>
            {eaters.map((person) => (
              <PersonMark key={person.id} name={person.display_name} colour={person.colour} className="size-5 text-[0.625rem]" />
            ))}
            <span className="sr-only">{t("eaters", { names: new Intl.ListFormat(props.locale).format(eaters.map((person) => person.display_name)) })}</span>
          </>
        )}
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">{kind}</span>
        {meal.done ? (
          <>
            <Check className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t("done")}</span>
          </>
        ) : null}
      </span>
      <bdi className={`break-words ${meal.label.deleted ? "line-through" : "font-medium"}`}>{names.meal(meal.label)}</bdi>
      {meal.label.deleted ? <span className="sr-only">{t("deleted")}</span> : null}
      {props.only === null ? null : meal.portions.filter((portion) => portion.person_id === props.only?.id).map((portion) => (
        <span key={portion.person_id} className="text-xs text-muted-foreground">
          <bdi>{props.only?.display_name}</bdi> {amountText(portion.grams, meal.label.measure, props.locale)}
        </span>
      ))}
      {meal.unconverted ? <span className="text-xs text-muted-foreground">{t("unconverted_short")}</span> : null}
      {missing === 0 ? null : (
        <span className="flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
          <CircleSlash className="size-3.5 shrink-0" aria-hidden="true" />
          {t("missing", { count: missing })}
        </span>
      )}
    </button>
  );
}
