# src/

| File | What it holds |
|---|---|
| `recipes.ts` | `createRecipes({ storage, catalog, now? })`: the operations |
| `loops.ts` | E5: which recipe uses which, and finding a loop |
| `weight.ts` | E2, E3, E7: the finished weight and scaling |
| `catalog-access.ts` | calls to the catalog, with its refusals turned into recipes codes |
| `router.ts` | the contract's HTTP routes over a `Recipes` |
| `events.ts`, `support.ts` | publishing events; refusing, parsing, permissions, versions |
