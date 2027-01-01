// The pieces of a week's figures: the two rings of the mix, the grams of protein, carbs and fat against their targets,
// and the average energy per day (F6). A range is never one number.
import type { WeekTotals } from "@gramstock/nutrition-contract/inputs";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { certainRange, type ValueRange } from "@gramstock/nutrition-contract/values";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import type { PlannerMessages } from "./messages.ts";

/** In the order the rings and the legend go round. */
const MACROS = ["carbohydrate", "protein", "fat"] as const;
const COLOURS = { carbohydrate: "oklch(.55 .2 262)", protein: "oklch(.6 .14 60)", fat: "oklch(.52 .22 325)" } as const;
const DOTS = { carbohydrate: "bg-[oklch(.55_.2_262)]", protein: "bg-[oklch(.6_.14_60)]", fat: "bg-[oklch(.52_.22_325)]" } as const;

type Shares = NonNullable<WeekTotals["mix"]["planned"]>;

/** A range of whole grams, or one figure where its ends are the same. */
function grams(range: Pick<ValueRange, "min" | "max">, locale: string): string {
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  return format.format(range.min) === format.format(range.max) ? format.format(range.min) : format.formatRange(range.min, range.max);
}

/** One circle cut into the three shares; `pathLength` makes a dash a percentage. */
function Slices(props: { shares: Shares; radius: number; width: number }) {
  let start = 0;
  return MACROS.map((code) => {
    const share = props.shares[code] * 100;
    const offset = -start;
    start += share;
    return <circle key={code} cx="18" cy="18" r={props.radius} fill="none" stroke={COLOURS[code]} strokeWidth={props.width} pathLength="100" strokeDasharray={`${String(Math.max(0, share - 0.8))} 100`} strokeDashoffset={offset} transform="rotate(-90 18 18)" />;
  });
}

export function MixRings(props: { t: PlannerMessages; locale: string; title: string; mix: WeekTotals["mix"] }) {
  const { t, mix } = props;
  if (mix.planned === null) {
    return null;
  }
  const percent = new Intl.NumberFormat(props.locale, { style: "percent", maximumFractionDigits: 0 });
  const words = (shares: Shares) => new Intl.ListFormat(props.locale).format(MACROS.map((code) => `${t(`nutrient_${code}`)} ${percent.format(shares[code])}`));
  const label = mix.target === null ? t("mix_planned", { title: props.title, planned: words(mix.planned) }) : t("mix_label", { title: props.title, planned: words(mix.planned), target: words(mix.target) });
  return (
    <svg role="img" aria-label={label} viewBox="0 0 36 36" className="size-24 shrink-0">
      <Slices shares={mix.planned} radius={6} width={12} />
      {mix.target === null ? null : <Slices shares={mix.target} radius={16} width={3} />}
    </svg>
  );
}

export function Macros(props: { t: PlannerMessages; locale: string; week: WeekTotals }) {
  const { t, locale } = props;
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {MACROS.map((code) => {
        const { total, total_could_add, target } = props.week.nutrients[code];
        const nutrient = t(`nutrient_${code}`);
        return (
          <li key={code} className="flex items-center gap-1.5">
            <span className={`size-2.5 shrink-0 rounded-full ${DOTS[code]}`} aria-hidden="true" />
            {total === null ? t("macro_unknown", { nutrient }) : target === null ? t("macro_only", { nutrient, value: grams(certainRange(total, total_could_add), locale) }) : t("macro_of", { nutrient, value: grams(certainRange(total, total_could_add), locale), target: format.format(target) })}
          </li>
        );
      })}
    </ul>
  );
}

/** "Pesto has no value": the foods that widen the energy; null when none does. */
export function noEnergyText(t: PlannerMessages, locale: string, week: WeekTotals, nameOf: (id: FoodId) => string): string | null {
  const { missing } = week.nutrients.energy_kcal;
  return missing.length === 0 ? null : t("no_value_note", { names: new Intl.ListFormat(locale).format(missing.map(nameOf)), count: missing.length });
}

export function AverageEnergy(props: { t: PlannerMessages; locale: string; unit: EnergyUnit; week: WeekTotals; nameOf: (id: FoodId) => string }) {
  const { t, locale, unit } = props;
  const { average: known, average_could_add, average_target: target } = props.week.nutrients.energy_kcal;
  const average = known === null ? null : certainRange(known, average_could_add);
  const note = noEnergyText(t, locale, props.week, props.nameOf);
  const value = average === null ? t("unknown") : formatNutrient(average, unit, locale);
  // Some room beyond whichever reaches furthest.
  const scale = Math.max(average?.max ?? 0, target ?? 0) * 1.1;
  const at = (kcal: number) => `${String(scale === 0 ? 0 : (kcal / scale) * 100)}%`;
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{t("average_energy")}</span>
        <span className="text-muted-foreground tabular-nums">{target === null || average === null ? value : t("energy_of", { value: value.slice(0, -(unit.length + 1)), target: formatNutrient(target, unit, locale) })}</span>
      </div>
      {average === null ? null : (
        <div aria-hidden="true" className="relative h-2 rounded-full bg-muted">
          <span className="absolute inset-y-0 start-0 rounded-full bg-foreground/35" style={{ width: at(average.max) }} />
          <span className="absolute inset-y-0 start-0 rounded-full bg-foreground" style={{ width: at(average.min) }} />
          {target === null ? null : <span className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ insetInlineStart: at(target) }} />}
        </div>
      )}
      <p className="text-muted-foreground">
        {average === null ? "" : t(target === null ? "bar_hint_plain" : "bar_hint")}
        {note === null ? "" : ` ${note}`}
      </p>
    </div>
  );
}
