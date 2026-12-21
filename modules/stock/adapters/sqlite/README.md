# adapters/sqlite/

Stock's storage port on SQLite through Drizzle (`@gramstock/stock-sqlite`), built like the catalog's ([its README](../../../catalog/adapters/sqlite/README.md)): given a Drizzle database with foreign keys on, never opening one; migrations in `drizzle/`, applied by the host with `migrationsTable: "stock_migrations"`.

A package's movements are tied to it with a foreign key that includes the household. A product or food is a plain ID with no foreign key to the catalog (ERD rule 6.2). Passes stock's storage suite on a real file (`modules/stock/tests/sqlite-storage.test.ts`).
