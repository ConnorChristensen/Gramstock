"use client";
// What "Log a meal" needs of the plan (F15): today, the meal slots, the meals of the week looked at and who is in the
// household, handed to the shell, which gives it to the recipes module's screen.
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import type { PersonColour } from "@gramstock/shared/person-colour";
import { addDays, LocalDate } from "@gramstock/shared/dates";
import { PlanEntryId, type MealSlotId, type PersonId, type RecipeId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { usePlannerApi } from "./api.tsx";
import { plannerMessages, type Locale } from "./messages.ts";

export interface LoggingPlan {
  readonly today: LocalDate;
  readonly slots: readonly { readonly id: MealSlotId; readonly name: string }[];
  /** The meals that cook a recipe, of the weeks of the days that can be logged and of the meal asked for. */
  readonly meals: readonly {
    readonly entry_id: PlanEntryId;
    readonly recipe_id: RecipeId;
    readonly slot_id: MealSlotId;
    readonly date: LocalDate;
    readonly done: boolean;
    readonly portions: readonly { readonly person_id: PersonId; readonly grams: number }[];
  }[];
  readonly people: readonly { readonly person_id: PersonId; readonly name: string; readonly colour: PersonColour }[];
}

/** `meal` is a planned one to be cooked, with its day; null to log one from today. */
export function LogPlan(props: { locale: Locale; meal: { readonly entry: string; readonly date: string } | null; children: (plan: LoggingPlan) => ReactNode }) {
  const t = useMemo(() => plannerMessages(props.locale), [props.locale]);
  const api = usePlannerApi();
  const id = PlanEntryId.safeParse(props.meal?.entry);
  const date = LocalDate.safeParse(props.meal?.date);
  const asked = props.meal === null || (id.success && date.success);
  const week = useQuery({ ...api.planner.getWeek.queryOptions({ input: { date: date.data ?? null } }), enabled: asked });
  // F15: a meal can be logged for today or the six days before, which reach into the week before. The same week is read once.
  const current = useQuery({ ...api.planner.getWeek.queryOptions({ input: { date: null } }), enabled: asked });
  const today = current.data?.today;
  const before = useQuery({ ...api.planner.getWeek.queryOptions({ input: { date: today === undefined ? null : addDays(today, -6) } }), enabled: asked && today !== undefined });
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} }));
  const wanted = week.data?.meals.find((row) => row.id === id.data);
  const weeks = week.data === undefined || current.data === undefined || before.data === undefined ? null : [week.data, current.data, before.data];
  const open = weeks !== null && week.data !== undefined && people.data !== undefined && (props.meal === null || (wanted !== undefined && !wanted.done));
  // The plan as it was when the screen opened: saving marks a meal cooked, which mustn't take the form away.
  const [opened, setOpened] = useState<LoggingPlan | null>(null);
  if (opened === null && open) {
    setOpened({
      today: week.data.today,
      slots: week.data.slots.filter((slot) => slot.archived_at === null).map(({ id: slot, name }) => ({ id: slot, name })),
      meals: [...new Map(weeks.flatMap((each) => each.meals).map((meal) => [meal.id, meal])).values()].flatMap((meal) =>
        meal.kind !== "cook" || meal.recipe_id === null
          ? []
          : [{ entry_id: meal.id, recipe_id: meal.recipe_id, slot_id: meal.slot_id, date: meal.date, done: meal.done, portions: meal.portions.map(({ person_id, grams }) => ({ person_id, grams })) }],
      ),
      people: people.data.map((person) => ({ person_id: person.id, name: person.display_name, colour: person.colour })),
    });
  }
  if (opened !== null) {
    return props.children(opened);
  }
  const failed = week.isError || current.isError || before.isError || people.isError || !asked;
  const gone = weeks !== null && people.data !== undefined && !open;
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6">
      {failed || gone ? (
        <>
          <Alert variant="destructive">
            <AlertDescription>{failed ? t("load_failed") : wanted === undefined ? t("error_entry_not_found") : t("meal_done")}</AlertDescription>
          </Alert>
          <Button asChild variant="outline" className="h-11 w-fit px-4">
            <a href="/plan">{t("title")}</a>
          </Button>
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
