# ai

The optional AI helpers ([K](../../docs/features/k-ai-helpers/prd.md)). AI only reads and suggests, and writes to no other module. Built: the household's switch, and reading a recipe out of a text or the page a link points to (K7).

**Importing a recipe** (`importRecipe`, `POST /ai/recipe-imports`) stores nothing. The module sends the link or text and the categories' names and measures, checks the whole answer (`src/answer.ts`), looks each new category's name up among all foods, and returns what fills in the recipe form. The catalog and recipes are read through read-only ports with a context that can't write. Only how a call went is logged: its outcome, time and tokens.

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/ai`: `createAi({ storage, catalog, recipes, provider, log? })` and the HTTP router |
| `contract/` | `@gramstock/ai-contract`: records, inputs, refusal codes, events, HTTP routes, the provider, catalog, recipes and storage ports with its test suite |
| `adapters/memory/` | `@gramstock/ai-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/ai-sqlite`: the storage port on SQLite, with its migrations |
| `adapters/anthropic/` | `@gramstock/ai-anthropic`: the provider port on Anthropic's API |
| `ui/` | `@gramstock/ai-ui`: the settings card, “Import with AI” among the ways to start a recipe, and the screen its link or text is given on |

A provider is an adapter of `AiProvider`, to which each helper adds its own operation (`readRecipe`). Without one, or with AI off, nothing else in Gramstock changes.

Events are kept 30 days. A module installed later reads the settings from the API first.
