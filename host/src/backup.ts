// Backups of the database before something could damage its data. The host makes one itself before a risky
// migration (`migrateAll`); `bun run db:backup` makes one by hand, before any other destructive change.
// A backup is a whole SQLite file in `backups/` beside the database. None is ever deleted here.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { z } from "zod";
import { loadConfig } from "./config.ts";

const Check = z.array(z.object({ quick_check: z.string() }));
const Names = z.array(z.object({ name: z.string().nullable() }));

/** Statements that only add something empty. Anything else (dropping, rebuilding, updating, or one not known here) can lose or change data. */
const ADDS_ONLY = /^(CREATE TABLE|CREATE (UNIQUE )?INDEX|ALTER TABLE \S+ ADD)\b/iu;

export function isRisky(migration: string): boolean {
  return migration
    .replaceAll("--> statement-breakpoint", "")
    .replaceAll(/^\s*--.*$/gmu, "")
    .split(";")
    .map((statement) => statement.trim())
    .some((statement) => statement !== "" && !ADDS_ONLY.test(statement));
}

/** The names of the migrations in a folder that a database hasn't applied and that could damage its data. A new database has nothing to lose. */
export function riskyMigrations(client: Database, folder: string, table: string): string[] {
  if (client.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) === null) {
    return [];
  }
  const applied = new Set(Names.parse(client.query(`SELECT name FROM ${table}`).all()).map((row) => row.name));
  return readdirSync(folder)
    .filter((name) => !applied.has(name) && existsSync(join(folder, name, "migration.sql")))
    .filter((name) => isRisky(readFileSync(join(folder, name, "migration.sql"), "utf8")));
}

/** Copies the open database to a new file, checks the copy and returns its path. Throws if there is no good copy, so the caller stops. */
export function backUp(client: Database, now: () => number = Date.now): string {
  const source = resolve(client.filename);
  const folder = join(dirname(source), "backups");
  mkdirSync(folder, { recursive: true });
  const stamp = new Date(now()).toISOString().replaceAll(/[:.]/gu, "-");
  const copy = join(folder, `${basename(source, extname(source))}-${stamp}.sqlite`);
  if (existsSync(copy)) {
    throw new Error(`backup already exists: ${copy}`);
  }
  // Unlike copying the file, this includes what is still in the write-ahead log, and is safe while the host runs.
  client.query("VACUUM INTO ?").run(copy);
  const written = new Database(copy, { readonly: true });
  const problems = Check.parse(written.query("PRAGMA quick_check").all()).filter((row) => row.quick_check !== "ok");
  written.close();
  if (problems.length > 0) {
    rmSync(copy);
    throw new Error(`backup is damaged: ${problems.map((row) => row.quick_check).join("; ")}`);
  }
  return copy;
}

if (import.meta.main) {
  const { databasePath } = loadConfig(Bun.env);
  if (!existsSync(databasePath)) {
    console.error(`No database to back up at ${resolve(databasePath)}`);
    process.exit(1);
  }
  const client = new Database(databasePath, { readwrite: true, create: false });
  client.run("PRAGMA busy_timeout = 5000");
  console.log(`Backed up to ${backUp(client)}`);
  client.close();
}
