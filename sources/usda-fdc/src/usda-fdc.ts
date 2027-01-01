// Searches the local copy of USDA FoodData Central's Foundation Foods and SR Legacy by name (B4). The copy is a SQLite database
// of its own, made by `scripts/build.ts`, so no request leaves the computer. It implements `FoodLookupPort`.
import { z } from "zod";
import { type FoodLookupPort, type FoodSearch, MAX_FOOD_MATCHES } from "@gramstock/shared/food-lookup";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { foldedWords } from "@gramstock/shared/text";

/** The open database, as much of it as a search needs. Whoever runs the adapter provides it, with their SQLite driver. */
export interface UsdaDatabase {
  readonly all: (sql: string, params: readonly string[]) => unknown[];
  readonly close: () => void;
}

/** A nutrient without a figure is NULL in its column. */
const Row = z.object({
  fdc_id: z.int(),
  name: z.string(),
  category: z.string().nullable(),
  ...Object.fromEntries(NutrientCode.options.map((code) => [code, z.number().nullable()])),
});

/** A search of more words than this is cut to them. */
const MAX_WORDS = 10;

/** Foundation Foods come first: they are newer, and SR Legacy's many brands and ready meals would push them out of a short list. */
function search(database: UsdaDatabase, text: string): FoodSearch {
  const words = foldedWords(text).slice(0, MAX_WORDS);
  if (words.length === 0) {
    return { status: "found", foods: [] };
  }
  const where = words.map(() => "instr(search_name, ?) > 0").join(" AND ");
  const rows = database.all(`SELECT * FROM usda_food WHERE ${where} ORDER BY data_set = 'sr_legacy', length(name), name LIMIT ${String(MAX_FOOD_MATCHES)}`, words);
  return {
    status: "found",
    foods: rows.map((raw) => {
      const row = Row.parse(raw);
      const columns: Readonly<Record<string, unknown>> = row;
      return {
        fdc_id: row.fdc_id,
        name: row.name,
        category: row.category,
        values: NutrientCode.options.flatMap((code) => {
          const value = columns[code];
          return typeof value === "number" ? [{ code, per_100: value }] : [];
        }),
      };
    }),
  };
}

/**
 * `open` answers null while there is no database. It is called for each search, so a download shows without a restart.
 * `report` hears why a database couldn't be read.
 */
export function createUsdaFoods(open: () => UsdaDatabase | null, report: (error: unknown) => void = () => {}): FoodLookupPort {
  return {
    searchFoods: (text) => {
      try {
        const database = open();
        if (database === null) {
          return Promise.resolve({ status: "unavailable", reason: "not_downloaded" });
        }
        try {
          return Promise.resolve(search(database, text));
        } finally {
          database.close();
        }
      } catch (error) {
        report(error);
        return Promise.resolve({ status: "unavailable", reason: "unreadable" });
      }
    },
  };
}
