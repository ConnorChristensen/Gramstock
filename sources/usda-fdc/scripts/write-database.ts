// Writes the USDA foods into a SQLite database of their own. It replaces the whole file in one step, and only a file it made
// itself, so a wrong path can never overwrite another database.
import { Database } from "bun:sqlite";
import { existsSync, renameSync, rmSync } from "node:fs";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { foldedWords } from "@gramstock/shared/text";
import type { UsdaFood } from "../src/release.ts";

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

export function writeDatabase(path: string, release: string, foods: readonly UsdaFood[]): void {
  refuseAnotherFile(path);
  const next = `${path}.${String(process.pid)}.next`;
  rmSync(next, { force: true });
  const database = new Database(next, { create: true });
  try {
    database.run("CREATE TABLE usda_release (release TEXT NOT NULL)");
    database.run(`CREATE TABLE usda_food (fdc_id INTEGER PRIMARY KEY, name TEXT NOT NULL, search_name TEXT NOT NULL, category TEXT, ${NutrientCode.options.map((code) => `${code} REAL`).join(", ")})`);
    const insert = database.query(`INSERT INTO usda_food VALUES (${Array.from({ length: 4 + NutrientCode.options.length }, () => "?").join(", ")})`);
    database.transaction(() => {
      database.query("INSERT INTO usda_release VALUES (?)").run(release);
      for (const food of foods) {
        insert.run(food.fdc_id, food.name, foldedWords(food.name).join(" "), food.category, ...NutrientCode.options.map((code) => food.values[code] ?? null));
      }
    })();
  } finally {
    database.close();
  }
  renameSync(next, path);
}
