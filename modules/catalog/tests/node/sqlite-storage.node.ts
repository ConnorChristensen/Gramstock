// The SQLite adapter on Node.js: the catalog's storage test suite against better-sqlite3, a different
// Drizzle driver from the Bun one the host uses. Run by `bun test` through sqlite-on-node.test.ts, which
// starts Node itself: Node strips the types and runs the sources as they are, so they use only syntax that
// can be stripped (no enums, namespaces or parameter properties).
// It proves the adapter, which is given its database and never opens one, works wherever Drizzle's
// synchronous SQLite drivers do (decisions/architecture.md). Prints one line per test; exits 1 on a failure.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { storageTests } from "@gramstock/catalog-contract/storage-suite";
import { createSqliteStorage } from "@gramstock/catalog-sqlite/sqlite-storage";

const migrationsFolder = join(import.meta.dirname, "..", "..", "adapters", "sqlite", "drizzle");
const folder = mkdtempSync(join(tmpdir(), "gramstock-catalog-node-"));
let count = 0;

function newStorage() {
  count += 1;
  const db = drizzle({ client: new Database(join(folder, `test-${String(count)}.sqlite`)) });
  db.run(sql`PRAGMA journal_mode = WAL`);
  db.run(sql`PRAGMA foreign_keys = ON`);
  migrate(db, { migrationsFolder, migrationsTable: "catalog_migrations" });
  return createSqliteStorage(db);
}

let failed = 0;
for (const test of storageTests(newStorage)) {
  try {
    await test.run();
    console.log(`pass: ${test.name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL: ${test.name}: ${String(error)}`);
  }
}
rmSync(folder, { recursive: true, force: true });
console.log(`${String(count - failed)} passed, ${String(failed)} failed on Node.js ${process.version} with better-sqlite3`);
process.exit(failed === 0 ? 0 : 1);
