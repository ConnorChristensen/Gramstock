// A nutrition figure as a person reads it, through `Intl` with their locale (ERD section 13, rule 3). Figures arrive
// in kcal and grams; kJ is for display only (L5). A range stays a range.

/** `salt` is grams shown to two decimals; other grams have one. */
export type NutrientDisplay = "kcal" | "kJ" | "g" | "salt";

/** One figure, or a range from the lowest it can be to the highest. */
export type NutrientFigure = number | { readonly min: number; readonly max: number };

export const KJ_PER_KCAL = 4.184;

const DECIMALS: Readonly<Record<NutrientDisplay, number>> = { kcal: 0, kJ: 0, g: 1, salt: 2 };

/** `energy` figures are given in kcal, whichever of kcal and kJ is shown. */
export function formatNutrient(figure: NutrientFigure, display: NutrientDisplay, locale: string): string {
  const factor = display === "kJ" ? KJ_PER_KCAL : 1;
  const energy = display === "kcal" || display === "kJ";
  // `Intl` knows the gram as a unit, but not the kilocalorie or kilojoule: those get their symbol after the number.
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: DECIMALS[display], ...(energy ? {} : { style: "unit", unit: "gram" }) });
  const text =
    typeof figure === "number"
      ? format.format(figure * factor)
      : figure.min === figure.max
        ? format.format(figure.min * factor)
        : format.formatRange(figure.min * factor, figure.max * factor);
  return energy ? `${text} ${display}` : text;
}
