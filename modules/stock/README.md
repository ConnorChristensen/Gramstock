# stock

Packages, dates and totals ([C](../../docs/features/c-expiry-defaults/prd.md), [D](../../docs/features/d-stock/prd.md)): what the household has, when it goes off, and what a scan-out removes. The logic runs on a storage port, so it works with any adapter that passes the storage suite, and on the catalog through the catalog's contract, so it works with any catalog that keeps it.

| Folder | What it holds |
|---|---|
| `contract/` | `@gramstock/stock-contract`: the tables as Zod schemas, the inputs, the refusal codes, the `Stock` interface, the storage port and its test suite |
| `src/` | `@gramstock/stock`: the rules, `createStock({ storage, catalog, now? })` |
| `adapters/memory/` | `@gramstock/stock-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/stock-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/stock-ui`: the stock screens (see its [README](ui/README.md)) |
| `tests/` | the module's tests |

## What it does so far
Requirements C1, C2, C4, C5, C6 (the date typed from a package arrives as a date; reading the typed digits is `parsePrintedDate` in `shared/`), D1, D4, D5, D6, D7, D8, D9, D10, D11 (recorded, not yet shown), D12 (the package), D14 (the list, not the reminder), D16, F8a (stock's side), B9 (a category's minimum, and which categories are below it), B3 and B9a as they reach stock, and the version check and repeat-safety of ERD rules 6.8 and 6.12. Every operation takes the request context.

- **Shelf lives** (C2, `src/shelf-lives.ts`): named sets of date type (including "never expires"), sealed, opened, frozen and after-thawing lengths, and "frozen by default", with names and values each unique (`listShelfLives`, `createShelfLife`, `updateShelfLife`, `deleteShelfLife`, which says what the products using it pick instead). A product picks one, sets values of its own, or asks for a date each time (`setFoodShelfLife`, `effectiveShelfLife`); categories pass nothing down. `setLeftoversShelfLife` gives a new dish "Leftovers" (E5a). The household's `printed_date_order` (`dmy` or `mdy`) is the order a screen reads a typed printed date in (C6); its `expiring_soon_days` (0 to 365, 7 until changed) is how far ahead the expiry list looks (D14); the reminder time is kept (`householdSettings`) and nothing acts on it.
- **Adding** (`addPackages`, `scanIn`): sealed, full size as remaining, frozen if its shelf life says frozen by default (`addPackages` can say otherwise with `frozen`); the date is the typed one, else today + the length for the state, else `date_required`. A scan adds one package of the product's size; a loose product asks for the amount. Foods marked not stocked refuse (`setNotStocked`).
- **Correcting by hand** (`setPackageAmount`, `setPackageDate`, D18).
- **Following a corrected package size** (`followCatalog`, D18, `src/follow-catalog.ts`): reads the catalog's events from the last one handled and gives sealed packages of a product's old size the new one. The host calls it after each catalog change, at start and once a minute. Stock installed later has nothing to fill in. Corrections made while it was down for more than 30 days are lost with their events; such a package is corrected by hand.
- **Open, freeze, thaw** (`openPackage`, `freezePackage`, `thawPackage`) and **removing** (`scanOut`, `removePackage`, used up or binned). A scan-out takes the package deductions would draw from next: probably empty first, then opened, then the soonest date, frozen last (`src/order.ts`).
- **The last hour's scans** (`recentScans`, D16): packages scanned in from any device and unknown barcodes noted with `recordUnknownScan`, newest first; a barcode leaves once a product has it. `undoAdd` takes back a package nothing else has happened to, as neither used up nor binned.
- **Totals** (`available`, `availableMany` for several foods at once, `availableOn` for a day to come with every package in the order cooking takes them (F14), `inStockProducts`, and `liveCooks` for the host, the cooks whose leftovers are still there): a product's or category's amount and package count, the products that make it up and how much of each is frozen, each product in a category counted once; probably-empty packages counted apart; products measured the other way left out and named.
- **Cooking** (D7, D11, F8, F8a): `planDeductions` is a dry run: which packages give how much of each food, in draw order with those past their date last (D7a, `src/past-date.ts`), and what is short. `applyDeductions` takes the amounts as the person left them under one `cook_id`, opens a sealed package left with some in it and records shortfalls (`listShortfalls`); it is refused whole if a package changed since the plan, or is past its date and not in `past_date_ok`. `addPackages` with `added_via: "cook"` and the `cook_id` adds the leftovers. `undoCook` puts everything back, or refuses once a package drawn from is removed or the leftovers are touched. Calling either twice changes nothing.
- **Suggesting a shelf life** (C2a): `mostPickedShelfLife` says which named shelf life most of some products picked. Which products those are is the catalog's answer (`likeProducts`).
- **Expiry** (`expiryList`): overdue (best before passed), expired (use by passed), expiring soon, for the household's own day.
- Every change writes a movement (`listMovements`). Actions carry a movement ID the caller chose: sending one twice changes nothing.
- **Minimum in stock** (`setKeepStocked`, `belowMinimum`, B9): a category only, in its measure. Every product inside it, at any depth, counts once, as `available` counts it; a sub-category gets no share of the minimum. A deleted category's minimum no longer applies. A not-stocked food can't have one, and one with a minimum can't be marked not stocked (B9a).
- **Events:** every change saves an event in its transaction (`stock.package.changed`, `shortfall.recorded`, `shortfall.resolved`, `shelf_life.changed`, `not_stocked.changed`, `stock.keep_stocked.changed`, `settings.changed`, `unknown_scan.recorded`). `listEvents(context, { after, limit })` reads them; `pruneEvents()` deletes those older than 30 days (ERD section 12, rule 6.11).
- **HTTP:** `createStockRouter(stock)` (`src/router.ts`) implements the contract's routes (`contract/src/routes.ts`, generated `contract/openapi.json`). The host mounts it at `/stock`, on the real catalog.

Failures throw `StockFailure`, whose `error` is a code with typed parameters (`contract/src/errors.ts`).

## Not built yet
- Dismissing a shortfall.
- Keep-stocked rules (B9, `below_minimum`), the daily reminder, the history and drift report (D15), and listing dated packages of a food that now never expires.

## Using it
```ts
const stock = createStock({ storage: createMemoryStorage(), catalog });
await stock.addPackages(context, { ids: [newId(PackageId)], product_id, date: LocalDate.parse("2026-06-01") });
```
`catalog` is anything that keeps the catalog's contract for the calls stock makes (`contract/src/catalog-port.ts`): the real module in one process. Stock's tests wire a small fake (`tests/fake-catalog.ts`) because a module may import another's contract only, never its code; the host's tests (`host/tests/host.test.ts`) run the two together.

A new adapter runs `storageTests(create)` from `contract/src/storage-suite.ts` with its own test runner. See `tests/memory-storage.test.ts` and `tests/sqlite-storage.test.ts` (a real file).

After a change to `contract/src/routes.ts` or `events.ts`, run `bun run contracts` to rewrite the generated files; `bun run check` fails while they are out of date.
