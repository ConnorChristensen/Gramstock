// A real SQLite file for a test: opened with Bun's driver the way the host opens it (foreign keys on,
// write-ahead log), migrated with the adapter's migrations, and deleted when the test process ends.
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { sql } from "drizzle-orm";

const migrationsFolder = join(import.meta.dir, "..", "adapters", "sqlite", "drizzle");
const folders: string[] = [];

process.on("exit", () => {
  for (const folder of folders) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A new, empty, migrated database file, and the Drizzle database over it. */
export function newSqliteDatabase() {
  const folder = mkdtempSync(join(tmpdir(), "gramstock-nutrition-"));
  folders.push(folder);
  const db = drizzle({ client: new Database(join(folder, "test.sqlite")) });
  db.run(sql`PRAGMA journal_mode = WAL`);
  db.run(sql`PRAGMA foreign_keys = ON`);
  migrate(db, { migrationsFolder, migrationsTable: "nutrition_migrations" });
  return db;
}
