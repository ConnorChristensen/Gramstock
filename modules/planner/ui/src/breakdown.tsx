// A person's week in full (F6, F6a, F11): what could be over a target and why, the other four nutrients as plain
// numbers, what is unknown, and how exact it all is. A day has no such panel, on purpose.
import type { WeekTotals } from "@gramstock/nutrition-contract/inputs";
import { certainRange, type NutrientValue } from "@gramstock/nutrition-contract/values";
import type { WeekNutritionViewWire } from "@gramstock/planner-contract/wire";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Flags } from "./flags.tsx";
import type { PlannerMessages } from "./messages.ts";
import { MARKED, useFoodName } from "./nutrition.ts";
import { Panel } from "./panel.tsx";
import { AverageEnergy, Macros, MixRings } from "./week-figures.tsx";

const OTHER = ["fibre", "sugars", "saturated_fat", "salt"] as const;

export function Breakdown(props: { t: PlannerMessages; locale: string; title: string; week: WeekTotals; data: WeekNutritionViewWire; close: () => void }) {
  const { t, locale, week, data } = props;
  const nameOf = useFoodName(locale, data);
  const unit = data.reader.energy_unit;
  const list = (ids: readonly FoodId[]) => new Intl.ListFormat(locale).format(ids.map(nameOf));
  const over = MARKED.flatMap((code): { code: (typeof MARKED)[number]; text: string }[] => {
    const nutrient = week.nutrients[code];
    // F6a: generic ingredients, and foods without a value.
    const causes = [...new Set([...week.ranged_by.filter((cause) => cause.adds[code] > 0).map((cause) => cause.food_id), ...(nutrient.average_could_add > 0 ? nutrient.missing : [])])];
    if (!nutrient.could_be_over || nutrient.average_target === null || causes.length === 0) {
      return [];
    }
    // F6a: with a meal skipped the target is no longer the daily one, so no figure is put on it.
    if (week.skipped_meals > 0) {
      return [{ code, text: code === "energy_kcal" ? t("could_be_over_planned_energy", { names: list(causes) }) : t("could_be_over_planned", { nutrient: t(`nutrient_${code}`), names: list(causes) }) }];
    }
    const target = formatNutrient(nutrient.average_target, code === "energy_kcal" ? unit : "g", locale);
    return [{ code, text: code === "energy_kcal" ? t("could_be_over_energy", { target, names: list(causes) }) : t("could_be_over", { target, nutrient: t(`nutrient_${code}`), names: list(causes) }) }];
  });
  // A nutrient that a limit in grams already shows isn't listed again; a share of energy says nothing of the grams.
  const plain = OTHER.filter((code) => code === "saturated_fat" || !week.flags.some((flag) => flag.code === code));
  const figure = (code: (typeof OTHER)[number], value: NutrientValue) => {
    if (value.status === "unknown") {
      return t("unknown");
    }
    return formatNutrient(value.status === "known" ? value.range : certainRange(value.range, value.could_add), code === "salt" ? "salt" : "g", locale);
  };
  /** F11: what the foods without a value could add over the week, nutrient by nutrient. */
  const couldAdd = NutrientCode.options.flatMap((code) => {
    const amount = week.missing_values.could_add[code];
    // Nothing that would be shown as 0.
    if (amount < (code === "energy_kcal" ? 0.5 : code === "salt" ? 0.005 : 0.05)) {
      return [];
    }
    const value = formatNutrient(amount, code === "energy_kcal" ? unit : code === "salt" ? "salt" : "g", locale);
    return [code === "energy_kcal" ? value : t("amount_of", { value, nutrient: t(`nutrient_${code}`).toLocaleLowerCase(locale) })];
  });
  return (
    <Panel closeLabel={t("close")} close={props.close}>
      <DialogHeader>
        <DialogTitle className="leading-snug break-words">{props.title}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-4 text-sm">
        {week.skipped_meals === 0 ? null : <p className="break-words">{t("skipped_note", { count: week.skipped_meals })}</p>}
        {over.map((line) => (
          <p key={line.code} className="break-words">{line.text}</p>
        ))}
        <div className="flex flex-col gap-3">
          <AverageEnergy t={t} locale={locale} unit={unit} week={week} nameOf={nameOf} />
          <div className="flex flex-wrap items-center gap-3">
            <MixRings t={t} locale={locale} title={props.title} mix={week.mix} />
            <Macros t={t} locale={locale} week={week} />
          </div>
        </div>
        {week.flags.length === 0 && week.per_day === null ? null : (
          <section className="flex flex-col border-t pt-3">
            <h3 className="font-semibold">{t(week.flags.length === 0 ? "per_day_title" : "flags_title")}</h3>
            {week.flags.length === 0 ? null : <p className="text-muted-foreground">{t("per_day_title")}</p>}
            {week.skipped_days === 0 ? null : <p className="text-muted-foreground">{t("flags_skipped", { count: week.skipped_days })}</p>}
            <Flags t={t} locale={locale} flags={week.flags} list={list} />
            <dl className="flex flex-col">
              {week.per_day === null
                ? null
                : plain.map((code) => {
                    const value = week.per_day?.[code];
                    return value === undefined ? null : (
                      <div key={code} className="flex justify-between gap-3 border-b py-2 last:border-b-0">
                        <dt className="min-w-0">
                          {t(`nutrient_${code}`)}
                          {value.status === "known" ? null : <span className="block break-words text-muted-foreground">{t("no_value_for", { names: list(value.missing), count: value.missing.length })}</span>}
                        </dt>
                        <dd className="shrink-0 font-medium tabular-nums">{figure(code, value)}</dd>
                      </div>
                    );
                  })}
            </dl>
          </section>
        )}
        <section className="flex flex-col gap-1 border-t pt-3">
          <h3 className="font-semibold">{t("exact_title")}</h3>
          <ul className="flex flex-col gap-1">
            {week.accuracy.generic.map((food) => (
              <li key={`generic ${food}`} className="break-words">{t("exact_generic", { name: nameOf(food) })}</li>
            ))}
            {week.missing_values.food_ids.length === 0 || couldAdd.length === 0 ? null : (
              <li className="break-words">{t("exact_missing", { names: list(week.missing_values.food_ids), count: week.missing_values.food_ids.length, amounts: new Intl.ListFormat(locale).format(couldAdd) })}</li>
            )}
            {week.estimated.map((food) => (
              <li key={`estimated ${food}`} className="break-words">{t("exact_estimated", { name: nameOf(food) })}</li>
            ))}
            <li>{t(week.plates_weighed === "all" ? "exact_plates_all" : week.plates_weighed === "some" ? "exact_plates_some" : "exact_plates")}</li>
          </ul>
        </section>
      </div>
    </Panel>
  );
}
