# planner

The week plan ([F](../../docs/features/f-week-planner/prd.md)).

| Folder | What it holds |
|---|---|
| `contract/` | `@gramstock/planner-contract`: records, views, refusal codes, events, HTTP routes, ports to other modules, the storage port and its test suite |
| `adapters/memory/` | `@gramstock/planner-memory`: the storage port kept in memory |
| `adapters/sqlite/` | `@gramstock/planner-sqlite`: the storage port on SQLite through Drizzle, with its migrations |
| `tests/` | the module's tests |
