// The pie chart on a recipe's and a template's nutrition card: each macro's share of the energy (E4).
import { Pie, PieChart } from "recharts";
import type { NutrientValues } from "@gramstock/nutrition-contract/values";
import type { NutritionMessages } from "./messages.ts";

/** In the order of the slices, with the kcal in a gram of each. The colour follows the device's light or dark. */
const MACROS = [
  { code: "carbohydrate", kcal: 4, colour: "light-dark(#2563eb, #60a5fa)" },
  { code: "protein", kcal: 4, colour: "light-dark(#c2660a, #fbbf24)" },
  { code: "fat", kcal: 9, colour: "light-dark(#a21caf, #e879f9)" },
] as const;

/** The chart's width and height in pixels. */
const SIZE = 80;

export type Macro = (typeof MACROS)[number]["code"];

/** The slices, each a share from 0 to 1; or the macro that isn't known, without which there is no chart (E6). */
export type MacroShares = { readonly slices: readonly { readonly code: Macro; readonly colour: string; readonly share: number }[] } | { readonly unknown: Macro };

/** Null when there is no energy in any of them to share out. A range counts as its average. */
export function macroShares(values: NutrientValues): MacroShares | null {
  const slices: { code: Macro; colour: string; share: number }[] = [];
  for (const { code, kcal, colour } of MACROS) {
    const value = values[code];
    if (value.status !== "known") {
      return { unknown: code };
    }
    slices.push({ code, colour, share: value.range.avg * kcal });
  }
  const sum = slices.reduce((total, slice) => total + slice.share, 0);
  return sum === 0 ? null : { slices: slices.map((slice) => ({ ...slice, share: slice.share / sum })) };
}

/** The colour of a nutrient's slice, to mark its row with; undefined when it has none. */
export function sliceColour(shares: MacroShares | null, code: string): string | undefined {
  return shares !== null && "slices" in shares ? shares.slices.find((slice) => slice.code === code)?.colour : undefined;
}

export function MacroPie(props: { t: NutritionMessages; locale: string; slices: Extract<MacroShares, { slices: unknown }>["slices"] }) {
  const percent = new Intl.NumberFormat(props.locale, { style: "percent", maximumFractionDigits: 0 });
  const [carbohydrate = "", protein = "", fat = ""] = props.slices.map((slice) => percent.format(slice.share));
  return (
    <div role="img" aria-label={props.t("chart_label", { carbohydrate, protein, fat })} className="shrink-0">
      {/* A picture with one label: nothing in it to hover or to tab to. Clockwise from the top. */}
      <PieChart width={SIZE} height={SIZE} accessibilityLayer={false}>
        <Pie data={props.slices.map((slice) => ({ share: slice.share, fill: slice.colour }))} dataKey="share" startAngle={90} endAngle={-270} outerRadius="100%" stroke="none" isAnimationActive={false} />
      </PieChart>
    </div>
  );
}
