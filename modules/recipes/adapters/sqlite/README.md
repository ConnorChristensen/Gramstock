# adapters/sqlite/

The recipes storage port on SQLite through Drizzle (`@gramstock/recipes-sqlite`). `createSqliteStorage(db, { serialize? })` takes a Drizzle SQLite database with a synchronous driver and never opens one. The database must have foreign keys on (checked) and the migrations applied.

| File | What it holds |
|---|---|
| `src/schema.ts` | the tables, declared once |
| `src/sqlite-storage.ts` | the storage port: reads parsed with the contract's schemas, transactions one at a time through the shared `Serializer` |
| `drizzle/` | the migrations, made by drizzle-kit from `schema.ts` (`bunx drizzle-kit generate --config drizzle.config.ts --name <what>`), never edited by hand; applied with `migrationsTable: "recipes_migrations"` |

Passes the recipes storage suite on a real file (`modules/recipes/tests/sqlite-storage.test.ts`).
