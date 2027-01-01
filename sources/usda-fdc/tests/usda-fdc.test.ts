// The USDA adapter on a made-up release in the real shape: the conversion, the database and the search. No network.
import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { readRelease, type UsdaFood, type UsdaRelease } from "../src/release.ts";
import { createUsdaFoods, type UsdaDatabase } from "../src/usda-fdc.ts";
import { writeDatabase } from "../scripts/write-database.ts";
import { onlyFileOf } from "../scripts/zip.ts";

const folder = mkdtempSync(join(tmpdir(), "usda-"));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });

const nutrient = (id: number, unitName: string, amount?: number) => ({ nutrient: { id, unitName }, ...(amount === undefined ? {} : { amount }) });
const food = (fdcId: number, description: string, ...foodNutrients: unknown[]) => ({ fdcId, description, foodCategory: { description: "Test Things" }, foodNutrients });
const foundation = (foods: readonly UsdaFood[], release = "2000-01-01"): UsdaRelease => ({ data_set: "foundation", release, foods });
const valuesOf = (...nutrients: unknown[]) => readRelease({ FoundationFoods: [food(1, "Test food", ...nutrients)] })[0]?.values;

test("takes per 100 g values with Gramstock's meaning of each nutrient, leaving out what USDA doesn't give (L11)", () => {
  expect(
    valuesOf(nutrient(1008, "kcal", 97), nutrient(1003, "g", 0.74), nutrient(1004, "g", 0.29), nutrient(1005, "g", 23), nutrient(1079, "g", 1.7), nutrient(1063, "g", 15.8), nutrient(1258, "g"), nutrient(1093, "mg", 400)),
  ).toEqual({ energy_kcal: 97, protein: 0.74, fat: 0.29, carbohydrate: 21.3, fibre: 1.7, sugars: 15.8, salt: 1 });
});

test("prefers Atwater specific energy, then general, then the plain figure, then kJ", () => {
  const all = [nutrient(1008, "kcal", 1), nutrient(2047, "kcal", 2), nutrient(2048, "kcal", 3), nutrient(1062, "kJ", 418.4)];
  expect(valuesOf(...all)).toEqual({ energy_kcal: 3 });
  expect(valuesOf(...all.slice(0, 2))).toEqual({ energy_kcal: 2 });
  expect(valuesOf(nutrient(1062, "kJ", 418.4))).toEqual({ energy_kcal: 100 });
});

test("knows the carbohydrate without fibre only when USDA gives fibre, or none in all, and never below 0", () => {
  expect(valuesOf(nutrient(1003, "g", 1), nutrient(1005, "g", 5))).toEqual({ protein: 1 });
  expect(valuesOf(nutrient(1005, "g", 0))).toEqual({ carbohydrate: 0 });
  expect(valuesOf(nutrient(1003, "g", 1), nutrient(1005, "g", -0.4))).toEqual({ protein: 1 });
});

test("leaves out a food with no value and refuses a unit it doesn't expect", () => {
  expect(readRelease({ FoundationFoods: [food(1, "Test empty", nutrient(1258, "g"))] })).toEqual([]);
  expect(() => valuesOf(nutrient(1093, "g", 1))).toThrow();
});

test("reads the one file of a ZIP archive", () => {
  // A minimal archive: local header, data, a directory entry and its end.
  const name = Buffer.from("a.json");
  const data = deflateRawSync(Buffer.from('{"a":1}'));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(data.length, 20);
  entry.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(local.length + name.length + data.length, 16);
  expect(onlyFileOf(Buffer.concat([local, name, data, entry, name, end])).toString()).toBe('{"a":1}');
});

function opened(path: string): UsdaDatabase {
  const database = new Database(path, { readonly: true });
  return { all: (sql, params) => database.query(sql).all(...params), close: () => { database.close(); } };
}

test("finds foods whose name holds every word, whatever its case, shorter names first, at most 20 (B4)", async () => {
  const path = join(folder, "usda.sqlite");
  const names = ["Testfruit, ripe, raw", "Testfruit, raw", "Testfruit, dried", ...Array.from({ length: 25 }, (_, index) => `Testgrain ${String(index + 10)}`)];
  writeDatabase(path, [foundation(readRelease({ FoundationFoods: names.map((name, index) => food(index + 1, name, nutrient(1008, "kcal", 50))) }))]);
  const foods = createUsdaFoods(() => opened(path));
  expect(await foods.searchFoods("RAW testfruit")).toEqual({
    status: "found",
    foods: [
      { fdc_id: 2, name: "Testfruit, raw", category: "Test Things", values: [{ code: "energy_kcal", per_100: 50 }] },
      { fdc_id: 1, name: "Testfruit, ripe, raw", category: "Test Things", values: [{ code: "energy_kcal", per_100: 50 }] },
    ],
  });
  const many = await foods.searchFoods("testgrain");
  expect(many.status === "found" ? many.foods.length : null).toBe(20);
  expect(await foods.searchFoods("  , ")).toEqual({ status: "found", foods: [] });
  expect(await foods.searchFoods("%")).toEqual({ status: "found", foods: [] });
});

test("finds SR Legacy's foods too, after Foundation Foods however long their names (B4)", async () => {
  const path = join(folder, "both.sqlite");
  const energy = nutrient(1008, "kcal", 50);
  writeDatabase(path, [
    { data_set: "sr_legacy", release: "2000-01", foods: readRelease({ SRLegacyFoods: [food(1, "Testfruit", energy), food(2, "Testfruit, raw", energy), food(3, "Testroot", energy)] }) },
    foundation(readRelease({ FoundationFoods: [food(4, "Testfruit, ripe and slightly ripe, raw", energy)] })),
  ]);
  const idsOf = async (text: string) => {
    const found = await createUsdaFoods(() => opened(path)).searchFoods(text);
    return found.status === "found" ? found.foods.map((each) => each.fdc_id) : null;
  };
  expect(await idsOf("testfruit")).toEqual([4, 1, 2]);
  expect(await idsOf("testroot")).toEqual([3]);
});

test("refuses a download of any other data set", () => {
  expect(() => readRelease({ SurveyFoods: [] })).toThrow();
});

test("says when there is no database or it can't be read", async () => {
  expect(await createUsdaFoods(() => null).searchFoods("x")).toEqual({ status: "unavailable", reason: "not_downloaded" });
  const path = join(folder, "broken.sqlite");
  writeFileSync(path, "not a database");
  expect(await createUsdaFoods(() => opened(path)).searchFoods("x")).toEqual({ status: "unavailable", reason: "unreadable" });
});

test("replaces its own database, and never any other file", () => {
  const path = join(folder, "again.sqlite");
  writeDatabase(path, [foundation([])]);
  writeDatabase(path, [foundation([], "2000-02-01")]);
  const other = join(folder, "household.sqlite");
  const database = new Database(other, { create: true });
  database.run("CREATE TABLE catalog_food (id TEXT)");
  database.close();
  expect(() => { writeDatabase(other, [foundation([])]); }).toThrow();
});
