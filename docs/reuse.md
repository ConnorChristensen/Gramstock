# Reusing existing code

Which existing open-source code Gramstock can use, port or learn from, and whether to start from scratch. It applies the licence rule in [decisions](decisions/licensing-and-reuse.md#2026-12-20-reuse-code-under-mit-compatible-licences-ported-logic-keeps-its-notice) to the architecture in the [ERD](erd.md). Product comparisons are in [comparisons/](comparisons/README.md); this file is about code.

## Decision
**Start the application and its architecture from scratch, build on libraries, and port Grocy's stock rules.** No existing app is worth forking ([decision](decisions/licensing-and-reuse.md#2026-12-20-build-from-scratch-on-libraries-port-grocys-stock-rules-and-openplates-usda-build)).

Why: no candidate matches the architecture (modules that meet only at oRPC + Zod contracts, a storage port per module, separable module folders: ERD sections 2, 3, 10) or the domain (everything in grams, packages as facts, recipes with a finished weight). Adapting one would mean rewriting most of it while also taking out behaviour Gramstock rules out, such as units per product, storage locations or guessed values. The parts that do carry over are small and self-contained, and they're listed below.

## How this was checked
On 2026-12-20: GitHub searches (pantry, grocy, meal plan, food tracker, kitchen inventory, ingredient parser), the apps in [comparisons/](comparisons/README.md) and the [PRD appendix](prd.md#appendix-prior-art-2026-12-19). Licences were read from each repository's licence file. The six MIT-licensed apps below were cloned and their structure, dependencies and relevant code read. Last-commit dates are as of that day.

## Whole apps under MIT-compatible licences
| Project | Stack | Last commit | Verdict |
|---|---|---|---|
| [Grocy](https://github.com/grocy/grocy) | PHP, Blade templates, JavaScript; one SQLite schema | 2026-12-18 | **Port its stock rules, don't fork.** `services/StockService.php` covers adding, consuming, opening and correcting stock per package, undoing bookings and tare weights: the reference for [C](features/c-expiry-defaults/prd.md) and [D](features/d-stock/prd.md). Its storage locations are left out ([decision](decisions/stock.md#2026-12-19-no-storage-locations)). |
| [openplate](https://github.com/LowCarbCheck/openplate) | TypeScript (strict), React Router, Express, Drizzle, Postgres, Zod 4 | 2026-12-01 | **Ideas only, don't fork.** It's a one-person diary whose data lives in the browser, with AI estimates from plate photos. `apps/inference/scripts/food-data/build-fdc-dataset.ts` builds a food table from FoodData Central Foundation and SR Legacy, with nutrient IDs checked against USDA's files, fallbacks where the two datasets use different IDs, and a missing value stored as null, never 0. **Don't port** its carbohydrate-basis code (`apps/app/app/lib/net-carbs.ts`): when a label's basis isn't stated it infers one from the numbers, where Gramstock treats the value as unknown ([L11](features/l-languages-and-regions/prd.md)). |
| [garde-manger](https://github.com/floriaaan/garde-manger) | TypeScript, AdonisJS, Kysely, Postgres; Expo native app | 2026-12-15 | **Ideas only.** A shared household pantry, but stock is counted in pieces with free-text units, expiry dates are AI estimates, and the app is native (out of scope, [PRD section 7](prd.md#7-out-of-scope-for-now)). Its backend splits each area into domain, application and infrastructure folders, a pattern worth comparing with Gramstock's modules. Very new. |
| [EverShelf](https://github.com/dadaloop82/EverShelf) | PHP, plain JavaScript | 2026-12-16 | **Ideas only.** `data/opened_shelf_life.json` gives a "check it" and a "probably gone" threshold after opening, per food family and storage place, built from FoodKeeper, EFSA guidance and Open Food Facts categories. The table's sources would each need a licence check before reusing the data itself. |
| [PantryButler](https://github.com/zedd00/PantryButler) | TypeScript, React + Vite, Hono, Postgres, Zod; Cooklang import | 2026-09-22 | **Screened only:** structure and dependencies read, domain not reviewed. A small project with nothing found that Gramstock lacks a better source for. |
| [calories-in](https://github.com/vangelov/calories-in) | TypeScript, Create React App | 2023-05-07 | **Skip:** inactive since 2023. |

## Not reusable as code
Their ideas and data models may still be learned from and credited. Their code may not be copied or ported:

| Project | Licence |
|---|---|
| Tandoor | AGPL-3.0 with the Commons Clause |
| Mealie, KitchenOwl, CookTrace, Cuicuit, Barcode Buddy | AGPL-3.0 |
| SparkyFitness | own licence, non-commercial use only |
| Open Food Facts server | AGPL-3.0 (Gramstock uses its API and data, which is ODbL) |

## Libraries
These are candidates, named without versions. Versions are pinned when the build starts ([code.md](contributing/code.md#dependencies)). Already chosen in [ERD section 11](erd.md#toolchain): oRPC (MIT), Zod (MIT), Drizzle (Apache-2.0), i18next with i18next-icu (MIT).

| Job | Candidate | Licence | Notes |
|---|---|---|---|
| Sign-in for the identity module ([A](features/a-accounts-and-households/prd.md)) | none | | Our own code on Bun's password hashing, instead of [Better Auth](https://github.com/better-auth/better-auth) (MIT) ([decision](decisions/architecture.md#2026-12-31-sign-in-is-our-own-code-on-buns-password-hashing)). |
| Barcode scanning with the phone camera | [barcode-detector](https://github.com/Sec-ant/barcode-detector) 3.2.6, a ponyfill of the browser's `BarcodeDetector` on [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) 3.1.9 | MIT (zxing-wasm builds on ZXing-C++, Apache-2.0) | Use the browser's own `BarcodeDetector` where `getSupportedFormats()` lists EAN-13, EAN-8, UPC-A and UPC-E, the ponyfill elsewhere. Built in: Chrome on Android (since 83), Chrome on macOS and ChromeOS only; not Firefox, and in Safari (every iPhone browser) only behind a flag (MDN browser-compat-data, checked 2026-12-22). So an iPhone needs the ponyfill. zxing-wasm fetches its `.wasm` file (about 940 KB for the reader) from the jsDelivr CDN by default; Gramstock serves it itself through `locateFile`, so scanning makes no outside request. |
| Open Food Facts lookups | [openfoodfacts-js](https://github.com/openfoodfacts/openfoodfacts-js), or a small fetch adapter | Apache-2.0 | Either way, the adapter validates responses with Zod (ERD section 11). Its npm package is `@openfoodfacts/openfoodfacts-nodejs`, still an alpha (2.0.0-alpha.36, checked 2026-12-22); the API's v3.6 product endpoint returns what D3 needs (`product_name_<language>`, `brands`, `categories_tags`, `product_quantity` with its unit), so a small fetch adapter is likely enough. |
| USDA FoodData Central | none | | Gramstock's own script reads the Foundation Foods and SR Legacy downloads ([sources/usda-fdc](../sources/usda-fdc/README.md)). |
| Installable web app | to be chosen: it must work with Next.js | | The web app uses Next.js ([decision](decisions/architecture.md#2026-12-20-the-reference-web-app-uses-nextjs-with-server-side-rendering-and-tanstack-query)), so vite-plugin-pwa doesn't apply. |
| UUIDv7 IDs | [uuid](https://github.com/uuidjs/uuid) | MIT | v7 support in the pinned version is *unverified*. |
| Ingredient-line parsing | none | | The TypeScript parsers found have very few users, so pasted recipes (E9a) are read by Gramstock's own code. |

## Starter template
[Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack) (MIT) generates a TypeScript monorepo. Its README (checked 2026-12-20) lists oRPC, Drizzle, SQLite and Postgres, Better Auth and a PWA add-on among its options. It lays a project out by app (server, web), not by module, so it can't give the layout in ERD section 10. **Use it once to compare how it wires oRPC, Drizzle and auth together, not as the base.** Whether its output passes Gramstock's compiler and lint settings is *unverified*.
