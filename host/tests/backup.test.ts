// Backups before a risky migration, and by hand: which migrations count, that the copy has everything, and that nothing is migrated without one.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backUp, isRisky, riskyMigrations } from "../src/backup.ts";
import { migrateAll, openDatabase } from "../src/database.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-backup-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

test("only migrations that add something empty are safe", () => {
  expect(isRisky("-- a note; DROP nothing\nCREATE TABLE `a` (`id` text);--> statement-breakpoint\nCREATE UNIQUE INDEX `i` ON `a` (`id`);")).toBe(false);
  expect(isRisky("ALTER TABLE `a` ADD `b` integer;")).toBe(false);
  expect(isRisky("ALTER TABLE `a` DROP COLUMN `b`;")).toBe(true);
  expect(isRisky("ALTER TABLE `a` RENAME TO `b`;")).toBe(true);
  expect(isRisky("CREATE TABLE `a` (`id` text);--> statement-breakpoint\nDROP TABLE `b`;")).toBe(true);
  expect(isRisky("-- why\nUPDATE `a` SET `b` = 1;")).toBe(true);
});

test("a migration is risky only until it is applied, and never on a new database", () => {
  mkdirSync(join(folder, "1_drop"));
  writeFileSync(join(folder, "1_drop", "migration.sql"), "DROP TABLE `a`;");
  const client = new Database(":memory:");
  expect(riskyMigrations(client, folder, "x_migrations")).toEqual([]);
  client.run("CREATE TABLE x_migrations (name text)");
  expect(riskyMigrations(client, folder, "x_migrations")).toEqual(["1_drop"]);
  client.run("INSERT INTO x_migrations VALUES ('1_drop')");
  expect(riskyMigrations(client, folder, "x_migrations")).toEqual([]);
});

test("a backup has what is still in the write-ahead log, and never replaces another", () => {
  const { $client: client } = openDatabase(join(folder, "home.sqlite"));
  client.run("CREATE TABLE a (b text)");
  client.run("INSERT INTO a VALUES ('kept')");
  const copy = backUp(client, () => 0);
  expect(copy).toEndWith(join("backups", "home-1970-01-01T00-00-00-000Z.sqlite"));
  expect(new Database(copy, { readonly: true }).query("SELECT b FROM a").get()).toEqual({ b: "kept" });
  expect(() => backUp(client, () => 0)).toThrow("already exists");
  client.close();
});

test("the host backs up once before a risky migration, and not when there is none", () => {
  const db = openDatabase(join(folder, "home.sqlite"));
  const backups = join(folder, "backups");
  migrateAll(db);
  migrateAll(db);
  expect(existsSync(backups)).toBe(false);

  // As if the catalog's risky migrations hadn't been applied yet. They fail on tables that already have them, after the backup.
  db.$client.run("DELETE FROM catalog_migrations WHERE name LIKE '%barcode%'");
  expect(() => { migrateAll(db); }).toThrow();
  expect(readdirSync(backups)).toHaveLength(1);
});

test("nothing is migrated if the backup fails", () => {
  const db = openDatabase(join(folder, "home.sqlite"));
  migrateAll(db);
  db.$client.run("DELETE FROM catalog_migrations WHERE name LIKE '%barcode%'");
  const applied = () => db.$client.query("SELECT count(*) AS n FROM catalog_migrations").get();
  const before = applied();
  writeFileSync(join(folder, "backups"), "a file where the folder should go");
  expect(() => { migrateAll(db); }).toThrow("EEXIST");
  expect(applied()).toEqual(before);
});
