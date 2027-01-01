// Writes the USDA foods into a SQLite database of their own. It replaces the whole file in one step, and only a file it made
// itself, so a wrong path can never overwrite another database.
import { Database } from "bun:sqlite";
import { existsSync, renameSync, rmSync } from "node:fs";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { foldedWords } from "@gramstock/shared/text";
import type { UsdaRelease } from "../src/release.ts";

function refuseAnotherFile(path: string): void {
  if (!existsSync(path)) {
    return;
  }
  const database = new Database(path, { readonly: true });
  try {
    if (database.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'usda_release'").get() === null) {
      throw new Error(`${path} exists and is not a USDA database: it is left as it is`);
    }
  } finally {
    database.close();
  }
}

export function writeDatabase(path: string, releases: readonly UsdaRelease[]): void {
  refuseAnotherFile(path);
  const next = `${path}.${String(process.pid)}.next`;
  rmSync(next, { force: true });
  const database = new Database(next, { create: true });
  try {
    database.run("CREATE TABLE usda_release (data_set TEXT PRIMARY KEY, release TEXT NOT NULL)");
    database.run(`CREATE TABLE usda_food (fdc_id INTEGER PRIMARY KEY, data_set TEXT NOT NULL, name TEXT NOT NULL, search_name TEXT NOT NULL, category TEXT, ${NutrientCode.options.map((code) => `${code} REAL`).join(", ")})`);
    const insert = database.query(`INSERT INTO usda_food VALUES (${Array.from({ length: 5 + NutrientCode.options.length }, () => "?").join(", ")})`);
    database.transaction(() => {
      for (const { data_set, release, foods } of releases) {
        database.query("INSERT INTO usda_release VALUES (?, ?)").run(data_set, release);
        for (const food of foods) {
          insert.run(food.fdc_id, data_set, food.name, foldedWords(food.name).join(" "), food.category, ...NutrientCode.options.map((code) => food.values[code] ?? null));
        }
      }
    })();
  } finally {
    database.close();
  }
  renameSync(next, path);
}
