// The plan's row of day marks (F6): under each day, each person's marks, and no numbers. A phone shows the day it shows,
// with a card per person's name. A day gone by shows what was saved of it, or says that nothing was (F10).
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { WeekNutritionViewWire } from "@gramstock/planner-contract/wire";
import type { LocalDate } from "@gramstock/shared/dates";
import { longDay } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";
import { Badges } from "./nutrition-badges.tsx";
import { missingText, useFoodName } from "./nutrition.ts";

export function NutritionRow(props: {
  t: PlannerMessages;
  locale: string;
  data: WeekNutritionViewWire;
  days: readonly LocalDate[];
  /** The people whose marks are shown; their names are too when everyone's plan is. */
  people: readonly PersonRecord[];
  named: boolean;
  dayClass: (date: LocalDate) => string;
}) {
  const { t, locale, data } = props;
  const nameOf = useFoodName(locale, data);
  const unsaved = (date: LocalDate) => props.people.filter((person) => data.not_saved.some((row) => row.date === date && row.person_id === person.id));
  // With no target anywhere, a day shows nothing.
  if (props.days.every((date) => unsaved(date).length === 0) && data.days.every((day) => Object.keys(day.marks).length === 0)) {
    return null;
  }
  return (
    <div role="group" aria-label={t("nutrition_row")} className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3 md:grid md:min-w-3xl md:grid-cols-[minmax(5rem,7rem)_repeat(7,minmax(0,1fr))] md:gap-0 md:rounded-none md:border-b md:p-0">
      <h3 className="text-sm font-semibold break-words md:p-2">{t("nutrition_row")}</h3>
      {props.days.map((date) => (
        <div key={date} role="group" aria-label={longDay(date, locale)} className={`flex min-w-0 flex-col gap-2 md:items-center md:border-s md:p-1 md:py-2 md:text-center ${props.dayClass(date)}`}>
          {props.people.length > 0 && unsaved(date).length === props.people.length ? (
            <p className="text-xs text-muted-foreground">{t("not_saved")}</p>
          ) : (
            props.people.map((person) => {
              if (unsaved(date).includes(person)) {
                // Some have the day saved and some don't, so this one is said to be whose.
                return (
                  <p key={person.id} className="text-xs text-muted-foreground">
                    <bdi className="block text-sm text-foreground">{person.display_name}</bdi>
                    {t("not_saved")}
                  </p>
                );
              }
              const day = data.days.find((row) => row.person_id === person.id && row.date === date);
              if (day === undefined || Object.keys(day.marks).length === 0) {
                return null;
              }
              const missing = missingText(t, Object.values(day.marks), nameOf);
              return (
                <div key={person.id} className="flex flex-wrap items-center justify-between gap-1 text-sm md:flex-col md:justify-center">
                  {props.named ? <bdi>{person.display_name}</bdi> : <span className="sr-only">{person.display_name}</span>}
                  <Badges t={t} marks={day.marks} />
                  {missing === null ? null : <span className="w-full text-xs break-words text-muted-foreground">{missing}</span>}
                </div>
              );
            })
          )}
        </div>
      ))}
    </div>
  );
}
