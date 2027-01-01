// Under the week (F6): each person's week, with "See breakdown". A phone has a card per person under the day, with the
// average energy and the week's four marks.
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { certainRange } from "@gramstock/nutrition-contract/values";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { WeekNutritionViewWire } from "@gramstock/planner-contract/wire";
import type { PersonId } from "@gramstock/shared/ids";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import { Button } from "@gramstock/ui/components/button";
import { Breakdown } from "./breakdown.tsx";
import { notMet } from "./flags.tsx";
import { weekRange } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";
import { Badges } from "./nutrition-badges.tsx";
import { MARKED, missingText, useFoodName } from "./nutrition.ts";
import { AverageEnergy, Macros, MixRings, noEnergyText } from "./week-figures.tsx";

export function WeekSummary(props: {
  t: PlannerMessages;
  locale: string;
  data: WeekNutritionViewWire;
  end: string;
  people: readonly PersonRecord[];
  /** Whether everyone's plan is shown: then each week is named. */
  named: boolean;
  /** The line saying what the colours mean, if it is the reader's to see. */
  legend: React.ReactNode;
}) {
  const { t, locale, data } = props;
  const nameOf = useFoodName(locale, data);
  const [open, setOpen] = useState<PersonId | null>(null);
  const weeks = props.people.flatMap((person) => {
    const week = data.weeks.find((row) => row.person_id === person.id);
    return week === undefined ? [] : [{ person, week, title: props.named ? t("week_person", { name: person.display_name }) : t("week_total") }];
  });
  if (weeks.length === 0) {
    return null;
  }
  const unit = data.reader.energy_unit;
  const opened = weeks.find((row) => row.person.id === open);
  return (
    <>
      <div className="max-md:hidden md:min-w-3xl">
        {weeks.map(({ person, week, title }) => (
          <section key={person.id} aria-label={title} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-center gap-4 border-b p-4 last:border-b-0 lg:grid-cols-[auto_auto_minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <MixRings t={t} locale={locale} title={title} mix={week.mix} />
            </div>
            <div className="flex flex-col items-start gap-1">
              <h3 className="text-sm font-semibold">{title}</h3>
              {week.mix.planned === null ? null : <p className="text-sm text-muted-foreground">{week.mix.target === null ? t("week_mix_plain") : t("week_mix")}</p>}
              <Button type="button" variant="outline" className="h-11 px-4" aria-label={t("see_breakdown_of", { title })} onClick={() => { setOpen(person.id); }}>{t("see_breakdown")}</Button>
              {notMet(week.flags) === 0 ? null : <p className="text-sm">{t("flags_not_met", { count: notMet(week.flags) })}</p>}
            </div>
            <Macros t={t} locale={locale} week={week} />
            <div className="max-lg:col-span-3">
              <AverageEnergy t={t} locale={locale} unit={unit} week={week} nameOf={nameOf} />
            </div>
          </section>
        ))}
      </div>
      <section className="flex flex-col gap-2 border-t pt-4 md:hidden">
        <div>
          <h3 className="text-sm font-semibold">{t("week_heading", { range: weekRange(data.start, props.end, locale) })}</h3>
          <p className="text-sm text-muted-foreground">{t("week_heading_hint")}</p>
          {props.legend}
        </div>
        {weeks.map(({ person, week, title }) => {
          const energy = week.nutrients.energy_kcal;
          const marks = Object.fromEntries(MARKED.map((code) => [code, week.nutrients[code].mark]));
          const missing = missingText(t, Object.values(marks), nameOf);
          const note = noEnergyText(t, locale, week, nameOf);
          return (
            <button key={person.id} type="button" className="flex flex-col gap-1 rounded-lg border p-3 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => { setOpen(person.id); }}>
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{title}</span>
                <span className="text-muted-foreground tabular-nums">{energy.average === null ? t("unknown") : formatNutrient(certainRange(energy.average, energy.average_could_add), unit, locale)}</span>
              </span>
              <span className="flex items-center justify-between gap-2">
                <Badges t={t} marks={marks} />
                <ChevronRight className="ms-auto size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
              </span>
              {missing === null ? null : <span className="text-muted-foreground">{missing}</span>}
              {note === null ? null : <span className="text-muted-foreground">{note}</span>}
              {notMet(week.flags) === 0 ? null : <span>{t("flags_not_met", { count: notMet(week.flags) })}</span>}
            </button>
          );
        })}
      </section>
      {opened === undefined ? null : <Breakdown t={t} locale={locale} title={opened.title} week={opened.week} data={data} close={() => { setOpen(null); }} />}
    </>
  );
}
