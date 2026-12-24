// A real SQLite file for a test: opened with Bun's driver the way the host opens it (foreign keys on,
// write-ahead log), migrated with the adapter's migrations, and deleted when the test process ends.
import { Database } from "bun:sqlite";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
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

function openDatabase() {
  const folder = mkdtempSync(join(tmpdir(), "gramstock-recipes-"));
  folders.push(folder);
  const db = drizzle({ client: new Database(join(folder, "test.sqlite")) });
  db.run(sql`PRAGMA journal_mode = WAL`);
  db.run(sql`PRAGMA foreign_keys = ON`);
  return { folder, db };
}

/** The adapter's migrations, oldest first. */
export function migrationNames(): string[] {
  return readdirSync(migrationsFolder).sort();
}

/** A new, empty, migrated database file, and the Drizzle database over it. */
export function newSqliteDatabase() {
  const { db } = openDatabase();
  migrate(db, { migrationsFolder, migrationsTable: "recipes_migrations" });
  return db;
}

/** A database with only these migrations, as an older version left it, and a way to bring it up to date. */
export function newSqliteDatabaseAt(names: readonly string[]) {
  const { folder, db } = openDatabase();
  const older = join(folder, "drizzle");
  for (const name of names) {
    cpSync(join(migrationsFolder, name), join(older, name), { recursive: true });
  }
  migrate(db, { migrationsFolder: older, migrationsTable: "recipes_migrations" });
  return {
    db,
    migrateAll: () => {
      migrate(db, { migrationsFolder, migrationsTable: "recipes_migrations" });
    },
  };
}
