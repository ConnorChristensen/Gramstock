# usda-fdc

A local copy of [USDA FoodData Central](https://fdc.nal.usda.gov)'s **Foundation Foods**, searched by name for a loose food's nutrition (B4). It implements `FoodLookupPort` from [`shared/src/food-lookup.ts`](../../shared/src/food-lookup.ts). A source only suggests: it imports `shared/` and nothing else (checked by `bun run boundaries`), and it never writes to a module. The data is in the public domain, needs no API key, and no search leaves the computer ([decision](../../docs/decisions/nutrition-and-planning.md#2026-12-29-usda-search-uses-a-local-database-of-foundation-foods)).

## Getting the data
Run `bun run usda:download` once. It downloads the release pinned in `scripts/build.ts` (2026-10-29, under 1 MB), checks its SHA-256 and writes `usda-fdc.sqlite` beside the household's database. Set `GRAMSTOCK_USDA_DATABASE_URL` (`file:<path>`) to keep it elsewhere. The host needn't be restarted. It is never committed: it can be made again at any time, and the script refuses to overwrite a file it didn't make.

For a newer release, change the date and checksum in `scripts/build.ts` and check the nutrient IDs in `src/release.ts`.

| File | What it does |
|---|---|
| `src/release.ts` | The Zod schema of USDA's JSON download and the conversion to per-100 g values |
| `src/usda-fdc.ts` | `createUsdaFoods(open)`: the search |
| `scripts/build.ts` | Downloads the release and writes the database (`write-database.ts`, `zip.ts`) |
| `tests/` | Made-up releases in the real shape; no network |

## The values
Per 100 g. A nutrient USDA doesn't give is left out, never 0, and so is a result below 0. A food with no value at all is not imported.

| Gramstock | USDA nutrient IDs, the first present |
|---|---|
| kcal | 2048 (Atwater specific factors), 2047 (general), 1008, 1062 (kJ ÷ 4.184) |
| Protein, saturated fat | 1003, 1258 |
| Fat | 1004, 1085 (NLEA) |
| Fibre | 1079, 2033 (AOAC 2011.25) |
| Sugars | 2000, 1063 (NLEA) |
| Carbohydrate | 1005 (by difference) − fibre, since USDA's includes it (L11). Without fibre it is unknown, unless the whole is 0 |
| Salt | 1093 (sodium, mg) × 2.5 ÷ 1000 |

**Gaps are common.** Of the 424 foods in the 2026-10-29 release, 50 have no energy figure and 177 no carbohydrate.

## The search
Every word typed must be part of the name, ignoring case and accents; shorter names come first, at most 20. Names are USDA's, in English.
