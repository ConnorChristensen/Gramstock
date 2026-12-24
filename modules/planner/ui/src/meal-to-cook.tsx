"use client";
// The planned meal a cook confirmation is for (F8): who is in the household and what each was planned to eat,
// handed to the shell, which gives it to the recipes module's screen.
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import type { PersonColour } from "@gramstock/shared/person-colour";
import { LocalDate } from "@gramstock/shared/dates";
import { PlanEntryId, type PersonId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { usePlannerApi } from "./api.tsx";
import { plannerMessages, type Locale } from "./messages.ts";

export interface MealEaters {
  readonly entry_id: PlanEntryId;
  readonly eaters: readonly { readonly person_id: PersonId; readonly name: string; readonly colour: PersonColour; readonly grams: number | null }[];
}

export function MealToCook(props: { locale: Locale; entryId: string; date: string; children: (meal: MealEaters) => ReactNode }) {
  const t = useMemo(() => plannerMessages(props.locale), [props.locale]);
  const api = usePlannerApi();
  const id = PlanEntryId.safeParse(props.entryId);
  const date = LocalDate.safeParse(props.date);
  const week = useQuery({ ...api.planner.getWeek.queryOptions({ input: { date: date.data ?? null } }), enabled: date.success });
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} }));
  const meal = week.data?.meals.find((row) => row.id === id.data);
  // The meal as it was when the confirmation opened: saving it marks it cooked, which mustn't take the form away.
  const [opened, setOpened] = useState<MealEaters | null>(null);
  if (opened === null && meal !== undefined && !meal.done && people.data !== undefined) {
    setOpened({
      entry_id: meal.id,
      eaters: people.data.map((person) => ({ person_id: person.id, name: person.display_name, colour: person.colour, grams: meal.portions.find((row) => row.person_id === person.id)?.grams ?? null })),
    });
  }
  if (opened !== null) {
    return props.children(opened);
  }
  const failed = week.isError || people.isError || !id.success || !date.success;
  const gone = week.data !== undefined && people.data !== undefined && (meal === undefined || meal.done);
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6">
      {failed || gone ? (
        <>
          <Alert variant="destructive">
            <AlertDescription>{failed ? t("load_failed") : meal === undefined ? t("error_entry_not_found") : t("meal_done")}</AlertDescription>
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
