# ai

The optional AI helpers ([K](../../docs/features/k-ai-helpers/prd.md)). AI only reads and suggests: it needs identity's request context, reads the catalog and recipes through read-only ports, and writes to no other module. So far: foods for a pasted recipe (K6).

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/ai`: `createAi({ storage, catalog, recipes, provider })`, the check of a provider's answer, and the HTTP router |
| `contract/` | `@gramstock/ai-contract`: records, inputs, refusal codes, events, HTTP routes, the provider port, the two module ports and the storage port with its test suite |
| `adapters/memory/` | `@gramstock/ai-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/ai-sqlite`: the storage port on SQLite, with its migrations |
| `adapters/anthropic/` | `@gramstock/ai-anthropic`: the provider port on Anthropic's API |
| `ui/` | `@gramstock/ai-ui`: the settings card, and the food suggester a shell gives to the recipe editor |

A provider is an adapter of `FoodMatchProvider`. It is given only the lines and the category names. Without one, or with AI off, nothing else in Gramstock changes.

Events are kept 30 days. A module installed later reads the settings from the API first.
