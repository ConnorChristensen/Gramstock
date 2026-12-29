// The local USDA database (sources/usda-fdc), opened read-only for each search: `bun run usda:download` makes or replaces it
// while the host runs.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { createUsdaFoods } from "@gramstock/usda-fdc/usda-fdc";
import type { FoodLookupPort } from "@gramstock/shared/food-lookup";

export function openUsdaFoods(path: string): FoodLookupPort {
  return createUsdaFoods(
    () => {
      if (!existsSync(path)) {
        return null;
      }
      const database = new Database(path, { readonly: true });
      return { all: (sql, params) => database.query(sql).all(...params), close: () => { database.close(); } };
    },
    (error) => { console.error("the USDA database can't be read", error); },
  );
}
