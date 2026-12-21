# catalog

The food list ([B](../../docs/features/b-foods/prd.md)): products and categories, membership between them, barcodes, and the household's picks for settings that flow down the tree. The logic runs on a storage port, so it works with any adapter that passes the storage suite.

| Folder | What it holds |
|---|---|
| `contract/` | `@gramstock/catalog-contract`: the tables as Zod schemas, the inputs, the refusal codes, the storage port and its test suite |
| `src/` | `@gramstock/catalog`: the rules, `createCatalog({ storage })` |
| `adapters/memory/` | `@gramstock/catalog-memory`: the storage port kept in memory |
| `tests/` | the module's tests |

## What it does so far
Requirements B1, B2, B3, B6, B10, B15 (exact part) and B16, and the version check and archiving of ERD rules 6.3 and 6.13. Every operation takes the request context and works on its household only (A6).

- **Foods:** `createFood` makes a product or category, with its parents and any categories made in place, in one transaction. `updateFood` edits with `expected_updated_at`. `archiveFood` never deletes.
- **Tree:** `addMembership` refuses loops of any length; `ancestors` returns every category above a food with its distance (the input of the inheritance rule in `shared/`); `descendants` returns every food inside a category, each once (stock's category totals); `parents` and `browse` list the tree.
- **Barcodes:** unique per household, several per product, `packages_per_scan` of at least 1.
- **Duplicates:** `findDuplicates` returns foods with the same words as a name, ignoring case, accents, punctuation and word order. The UI calls it before creating; `createFood` never refuses for a duplicate.
- **Picks:** `chooseInheritance` records which category wins a setting for a food when categories at the same distance disagree.

## Not built yet
Events and the HTTP routes (milestone 3), measure changes (B14), density, named portions, nutrition links, external references, merging, and the `prepared` flag recipes will need.

## Using it
```ts
const catalog = createCatalog({ storage: createMemoryStorage() });
await catalog.createFood(context, { kind: "product", id, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
```
Failures throw `CatalogFailure`, whose `error` is a code with typed parameters (`contract/src/errors.ts`).

A new adapter runs `storageTests(create)` from `contract/src/storage-suite.ts` with its own test runner. See `tests/memory-storage.test.ts`.
