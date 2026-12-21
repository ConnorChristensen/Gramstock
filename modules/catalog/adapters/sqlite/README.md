# adapters/sqlite/

The catalog's storage port on SQLite through Drizzle (`@gramstock/catalog-sqlite`). `createSqliteStorage(db, { serialize? })` takes a Drizzle SQLite database with a synchronous driver (`drizzle-orm/bun-sqlite` in the host, `drizzle-orm/better-sqlite3` on Node.js) and never opens one. The database must have foreign keys on (checked) and the migrations applied.

| File | What it holds |
|---|---|
| `src/schema.ts` | the tables, declared once; every key starts with `household_id` |
| `src/sqlite-storage.ts` | the storage port: reads parsed with the contract's schemas, transactions one at a time through the shared `Serializer` |
| `drizzle/` | the migrations, made by drizzle-kit from `schema.ts` (`bunx drizzle-kit generate --config drizzle.config.ts --name <what>`), never edited by hand; exported as `@gramstock/catalog-sqlite/migrations/*` for the host to apply with `migrationsTable: "catalog_migrations"` |

Passes the catalog's storage suite on a real file (`modules/catalog/tests/sqlite-storage.test.ts`) and on Node.js with better-sqlite3 (`sqlite-on-node.test.ts`). Why one serializer per connection: [decisions/architecture.md](../../../../docs/decisions/architecture.md).
