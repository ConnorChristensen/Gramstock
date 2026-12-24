// An amount as a person reads it, through `Intl` with their locale (ERD section 13, rule 3).
import type { Measure } from "./amounts/shared.ts";

/** Amounts arrive in g or ml; a large one is shown in kg or L, which is display only. */
export function formatAmount(value: number, measure: Measure, locale: string): string {
  const large = value >= 1000;
  const unit = measure === "g" ? (large ? "kilogram" : "gram") : large ? "liter" : "milliliter";
  return new Intl.NumberFormat(locale, { style: "unit", unit, maximumFractionDigits: 3 }).format(large ? value / 1000 : value);
}
