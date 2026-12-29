# catalog

The food list ([B](../../docs/features/b-foods/prd.md)): products and categories, membership between them, barcodes, and the household's picks for settings that flow down the tree. The logic runs on a storage port, so it works with any adapter that passes the storage suite.

| Folder | What it holds |
|---|---|
| `contract/` | `@gramstock/catalog-contract`: the tables as Zod schemas, the inputs, the refusal codes, the storage port and its test suite |
| `src/` | `@gramstock/catalog`: the rules, `createCatalog({ storage })` |
| `adapters/memory/` | `@gramstock/catalog-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/catalog-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `ui/` | `@gramstock/catalog-ui`: the food form, the food tree and the product names setting (see its [README](ui/README.md)) |
| `tests/` | the module's tests |

## What it does so far
Requirements B1, B2, B3, B6, B10, B15 (exact part), B16, B19 and B20, and the version check and archiving of ERD rules 6.3 and 6.12. Every operation takes the request context.

- **Foods:** `createFood` makes a product or category, with its parents and any categories made in place, in one transaction. `updateFood` edits with `expected_updated_at`. `archiveFood` never deletes.
- **Special categories** (B20): `setUp({ locale })`, for the host, makes the household's Fruit and Vegetable categories, or marks ones it has by name; `archiveFood` refuses them (`food_is_special`).
- **Dishes (E1):** a recipe's output is a `prepared` product. `saveDish` makes or renames it and `archiveDish` archives it, for the recipes module; `updateFood` and `archiveFood` refuse to rename or archive one (`food_is_dish`). The dish of one planned meal (F14) is made with `listed: false`: `listFoods`, `browse` and `findDuplicates` leave it out, and reading it by ID works as for any food.
- **Tree:** `addMembership` refuses loops of any length; `ancestors` returns every category above a food with its distance (the input of the inheritance rule in `shared/`); `descendants` returns every food inside a category, each once (stock's category totals); `parents` and `browse` list the tree; `getFoods` reads many foods by ID in one call (archived ones too; an unknown ID is left out); `listFoods` lists every food that is not archived, by name, for a food picker; `listMemberships` returns every edge between those foods, so a screen can group hundreds of foods by category with one call (D13).
- **The same product is refused** (B15): `createFood` and `updateFood` answer `product_exists`; `findSameProduct` says beforehand. `src/duplicates.ts` holds that rule and the softer look-alike one.
- **Barcodes:** 8 to 14 digits, unique, several per product. A barcode only names a product and has no amount. `listBarcodes` gives the one added first first, `replaceBarcode` puts another in one's place, and `listAllBarcodes` every one.
- **Duplicates:** `findDuplicates` returns foods with the same words as a name, ignoring case, accents, punctuation and word order. The UI calls it before creating; `createFood` never refuses for a duplicate.
- **Like products** (C2a): `likeProducts` says which products are alike by their Open Food Facts categories (`src/alike.ts`) and which are directly in some categories, without deleted ones and dishes.
- **Where a food came from** (B13): `setExternalRef` keeps the source, the ID there, the language of a name that isn't the household's, and the source's category codes; `externalRefs` reads them.
- **Picks:** `chooseInheritance` records which category wins a setting for a food when categories at the same distance disagree.
- **Person settings:** `personSettings` and `updatePersonSettings` keep how the asking person wants products shown (B19), checked with `expected_updated_at`.
- **Events:** every change saves an event in its transaction (`catalog.food.created`, `food.changed`, `food.archived`, `membership.changed`, `barcode.changed`, `inheritance.changed`, `settings.changed`). `listEvents(context, { after, limit })` reads them; `pruneEvents()` deletes those older than 30 days (ERD section 12, rule 6.11).
- **HTTP:** `createCatalogRouter(catalog)` (`src/router.ts`) implements the contract's routes (`contract/src/routes.ts`, generated `contract/openapi.json`). The host mounts it at `/catalog`.

## Not built yet
Measure changes (B14), average unit weights, nutrition links and merging.

## Using it
```ts
const catalog = createCatalog({ storage: createMemoryStorage() });
await catalog.createFood(context, { kind: "product", id, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
```
Failures throw `CatalogFailure`, whose `error` is a code with typed parameters (`contract/src/errors.ts`).

A new adapter runs `storageTests(create)` from `contract/src/storage-suite.ts` with its own test runner. See `tests/memory-storage.test.ts` and `tests/sqlite-storage.test.ts` (a real file; `tests/sqlite-on-node.test.ts` runs the suite on Node.js with better-sqlite3).

After a change to `contract/src/routes.ts` or `events.ts`, run `bun run contracts` to rewrite the generated files; `bun run check` fails while they are out of date.
