// The week against each limit and minimum (F7): what it asks, what was planned, and whether that meets it.
import type { Flag } from "@gramstock/nutrition-contract/inputs";
import { LIMITS } from "@gramstock/nutrition-contract/limits";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import type { PlannerMessages } from "./messages.ts";

/** The WHO guideline's limits that aren't met, for the line on the week: a limit on sugars is the person's own. */
export function notMet(flags: readonly Flag[]): number {
  return flags.filter((flag) => flag.state === "not_met" && flag.code !== "sugars").length;
}

export function Flags(props: { t: PlannerMessages; locale: string; flags: readonly Flag[]; list: (foods: readonly FoodId[]) => string }) {
  const { t, locale, list } = props;
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const amount = (flag: Flag, figure: number | { min: number; max: number }) => {
    if (LIMITS[flag.code].unit === "percent_energy") {
      if (typeof figure === "number") {
        return percent.format(figure / 100);
      }
      return figure.min === figure.max ? percent.format(figure.min / 100) : percent.formatRange(figure.min / 100, figure.max / 100);
    }
    return formatNutrient(figure, flag.code === "salt" ? "salt" : "g", locale);
  };
  const result = (flag: Flag) => {
    if (flag.state === "not_met") {
      return t(LIMITS[flag.code].kind === "max" ? "flag_over" : "flag_under");
    }
    return t(`flag_${flag.state}`);
  };
  return (
    <ul className="flex flex-col">
      {props.flags.map((flag) => (
        <li key={flag.code} className="flex justify-between gap-3 border-b py-2">
          <span className="min-w-0 break-words">
            {t(`flag_limit_${flag.code}`, { limit: amount(flag, flag.limit) })}
            {flag.missing.length === 0 ? null : <span className="block text-muted-foreground">{t("no_value_for", { names: list(flag.missing), count: flag.missing.length })}</span>}
            {flag.guessed.length === 0 ? null : <span className="block text-muted-foreground">{t("flag_guessed", { count: flag.guessed.length })}</span>}
          </span>
          <span className="shrink-0 text-end">
            {flag.value === null ? null : <span className="block font-medium tabular-nums">{flag.partial ? t("at_least", { value: amount(flag, flag.value.min) }) : amount(flag, flag.value)}</span>}
            <span className={`block ${flag.state === "not_met" ? "font-semibold" : "text-muted-foreground"}`}>{result(flag)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
