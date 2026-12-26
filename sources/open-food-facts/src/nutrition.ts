// Open Food Facts' nutrition data as a suggestion per 100 g or ml (B3, L11). Pure functions.
//
// API v3.6 gives the data in `nutrition` (read 2026-12-26). `aggregated_set` mixes labels with values estimated from the
// ingredient list, so only `input_sets` is read: each is one source's figures for one quantity, in the source's order.
// One set is used, not a mix (docs/decisions/foods.md, "Which Open Food Facts nutrition values are suggested").
import { z } from "zod";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { SuggestedNutrition } from "@gramstock/shared/barcode-lookup";
import { KJ_PER_KCAL } from "@gramstock/shared/format-nutrient";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";

/** Salt is 2.5 times its sodium (L11; Regulation (EU) No 1169/2011, Annex I). */
const SALT_PER_SODIUM = 2.5;

/**
 * Where "carbohydrate" on a label leaves fibre out, as Open Food Facts names the countries. A country not listed here is
 * unclear, not assumed. Read 2026-12-26:
 * - the European Union and the United Kingdom: Regulation (EU) No 1169/2011, Annex I, defines carbohydrate as what humans
 *   metabolise and fibre as what is not digested, and declares them apart (https://www.legislation.gov.uk/eur/2011/1169/annex/I);
 * - Australia and New Zealand: Food Standards Code, Schedule 11, S11-3: available carbohydrate is sugars, starch and the
 *   like, and by difference it has dietary fibre subtracted
 *   (https://www.legislation.gov.au/F2015L00481/2024-10-29/2024-10-29/text/original/epub/OEBPS/document_1/document_1.html).
 */
const EXCLUDES_FIBRE: ReadonlySet<string> = new Set(
  [
    "austria", "belgium", "bulgaria", "croatia", "cyprus", "czech-republic", "denmark", "estonia", "finland", "france",
    "germany", "greece", "hungary", "ireland", "italy", "latvia", "lithuania", "luxembourg", "malta", "netherlands", "poland",
    "portugal", "romania", "slovakia", "slovenia", "spain", "sweden", "united-kingdom", "australia", "new-zealand",
  ].map((country) => `en:${country}`),
);
/** Whose labels count fibre as carbohydrate, so fibre is subtracted. */
const INCLUDES_FIBRE = "en:united-states";

const Nutrient = z.object({ value: z.number().nonnegative(), unit: z.string(), modifier: z.string().nullish() });

const InputSet = z.object({
  source: z.string(),
  preparation: z.string(),
  per_quantity: z.coerce.number().positive(),
  per_unit: z.enum(["g", "ml"]),
  nutrients: z.record(z.string(), z.unknown()),
});
type InputSet = z.infer<typeof InputSet>;

/** `nutrition` as it arrives. A set that doesn't have the shape is skipped, so one bad set doesn't hide the others. */
export const Nutrition = z.object({ input_sets: z.array(z.unknown()) });

/** A nutrient of a set in the unit asked, per the set's quantity. A value with a modifier (`<`, `~`) isn't a value. */
function read(set: InputSet, name: string, unit: "g" | "kcal" | "kJ"): number | null {
  const parsed = Nutrient.safeParse(set.nutrients[name]);
  if (!parsed.success || (parsed.data.modifier ?? "") !== "") {
    return null;
  }
  const { value } = parsed.data;
  if (parsed.data.unit === unit) {
    return value;
  }
  return unit === "g" && parsed.data.unit === "mg" ? value / 1000 : null;
}

const rounded = (value: number): number => Number(value.toFixed(3));

/** The set's values per 100, in the order nutrients are listed; carbohydrate still as the label has it. */
function valuesOf(set: InputSet): ReadonlyMap<NutrientCode, number> {
  const kj = read(set, "energy-kj", "kJ");
  const sodium = read(set, "sodium", "g");
  const found: readonly (readonly [NutrientCode, number | null])[] = [
    ["energy_kcal", read(set, "energy-kcal", "kcal") ?? (kj === null ? null : kj / KJ_PER_KCAL)],
    ["protein", read(set, "proteins", "g")],
    ["carbohydrate", read(set, "carbohydrates", "g")],
    ["fat", read(set, "fat", "g")],
    ["fibre", read(set, "fiber", "g")],
    ["sugars", read(set, "sugars", "g")],
    ["saturated_fat", read(set, "saturated-fat", "g")],
    ["salt", read(set, "salt", "g") ?? (sodium === null ? null : sodium * SALT_PER_SODIUM)],
  ];
  const values = new Map<NutrientCode, number>();
  for (const [code, value] of found) {
    if (value !== null) {
      values.set(code, (value * 100) / set.per_quantity);
    }
  }
  return values;
}

/** Carbohydrate without fibre (L11), or null when the record doesn't settle whether fibre is in it. */
function withoutFibre(carbohydrate: number, fibre: number | undefined, countries: readonly string[]): number | null {
  if (fibre === 0) {
    return carbohydrate;
  }
  if (countries.length === 1 && countries[0] === INCLUDES_FIBRE) {
    return fibre === undefined || fibre > carbohydrate ? null : carbohydrate - fibre;
  }
  return countries.length > 0 && countries.every((country) => EXCLUDES_FIBRE.has(country)) ? carbohydrate : null;
}

/**
 * The suggestion from the first set that is a label or another named source, of the product as sold, in the product's
 * measure (either, when the product has none) and with at least one of the nutrients. Null when there is none.
 */
export function nutritionOf(nutrition: z.infer<typeof Nutrition>, measure: Measure | null, countries: readonly string[]): SuggestedNutrition | null {
  for (const raw of nutrition.input_sets) {
    const set = InputSet.safeParse(raw);
    if (!set.success || set.data.source === "estimate" || set.data.preparation !== "as_sold" || (measure !== null && set.data.per_unit !== measure)) {
      continue;
    }
    const values = valuesOf(set.data);
    if (values.size === 0) {
      continue;
    }
    const carbohydrate = values.get("carbohydrate");
    const net = carbohydrate === undefined ? null : withoutFibre(carbohydrate, values.get("fibre"), countries);
    const suggested: SuggestedNutrition["values"] = [];
    for (const [code, value] of values) {
      const per_100 = code === "carbohydrate" ? net : value;
      if (per_100 !== null) {
        suggested.push({ code, per_100: rounded(per_100) });
      }
    }
    return { per: set.data.per_unit, values: suggested, carbohydrate_unclear: carbohydrate === undefined || net !== null ? null : rounded(carbohydrate) };
  }
  return null;
}
