# ai

The optional AI helpers ([K](../../docs/features/k-ai-helpers/prd.md)). AI only reads and suggests, and writes to no other module. So far: the household's switch and the provider that would answer. No helper is built yet.

| Folder | What it holds |
|---|---|
| `src/` | `@gramstock/ai`: `createAi({ storage, provider })` and the HTTP router |
| `contract/` | `@gramstock/ai-contract`: records, inputs, refusal codes, events, HTTP routes, the provider port and the storage port with its test suite |
| `adapters/memory/` | `@gramstock/ai-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/ai-sqlite`: the storage port on SQLite, with its migrations |
| `adapters/anthropic/` | `@gramstock/ai-anthropic`: the provider port on Anthropic's API |
| `ui/` | `@gramstock/ai-ui`: the settings card |

A provider is an adapter of `AiProvider`, to which each helper adds its own operation. Without one, or with AI off, nothing else in Gramstock changes.

Events are kept 30 days. A module installed later reads the settings from the API first.
