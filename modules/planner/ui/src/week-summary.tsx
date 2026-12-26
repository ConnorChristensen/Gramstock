// Under the week (F6): each person's week. A phone has a card per person under the day, with the average energy and the
// week's four marks.
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { WeekNutritionViewWire } from "@gramstock/planner-contract/wire";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import { weekRange } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";
import { Badges } from "./nutrition-badges.tsx";
import { MARKED, missingText, useFoodName } from "./nutrition.ts";
import { AverageEnergy, leftOutText, Macros, MixRings } from "./week-figures.tsx";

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
  const weeks = props.people.flatMap((person) => {
    const week = data.weeks.find((row) => row.person_id === person.id);
    return week === undefined ? [] : [{ person, week, title: props.named ? t("week_person", { name: person.display_name }) : t("week_total") }];
  });
  if (weeks.length === 0) {
    return null;
  }
  const unit = data.reader.energy_unit;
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
            </div>
            <Macros t={t} locale={locale} week={week} />
            <div className="max-lg:col-span-3">
              <AverageEnergy t={t} locale={locale} unit={unit} week={week} />
            </div>
          </section>
        ))}
      </div>
      <section className="flex flex-col gap-2 border-t pt-4 md:hidden">
        <div>
          <h3 className="text-sm font-semibold">{t("week_heading", { range: weekRange(data.start, props.end, locale) })}</h3>
          {props.legend}
        </div>
        {weeks.map(({ person, week, title }) => {
          const energy = week.nutrients.energy_kcal;
          const marks = Object.fromEntries(MARKED.map((code) => [code, week.nutrients[code].mark]));
          const missing = missingText(t, Object.values(marks), nameOf);
          const note = leftOutText(t, locale, energy.left_out);
          return (
            <div key={person.id} className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{title}</span>
                <span className="text-muted-foreground tabular-nums">{energy.average === null ? t("unknown") : formatNutrient(energy.average, unit, locale)}</span>
              </span>
              <Badges t={t} marks={marks} />
              {missing === null ? null : <span className="text-muted-foreground">{missing}</span>}
              {note === null ? null : <span className="text-muted-foreground">{note}</span>}
            </div>
          );
        })}
      </section>
    </>
  );
}
