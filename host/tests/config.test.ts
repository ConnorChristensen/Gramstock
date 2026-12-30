// The host refuses to start on a bad setting, and says which one and why (ERD section 11).
import { expect, test } from "bun:test";
import { ConfigError, loadConfig } from "../src/config.ts";

const GOOD = { GRAMSTOCK_DEV_MODE: "1" };

function problemsOf(env: Record<string, string | undefined>) {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) {
      return error.problems;
    }
    throw error;
  }
  return [];
}

test("development mode alone is enough, and the defaults are the safe ones", () => {
  const config = loadConfig(GOOD);
  expect(config.host).toBe("127.0.0.1");
  expect(config.port).toBe(3000);
  expect(config.databasePath).toBe("./gramstock.sqlite");
});

test("without GRAMSTOCK_DEV_MODE=1 the host doesn't start (there is no sign-in to fall back on)", () => {
  expect(problemsOf({})).toEqual([{ setting: "GRAMSTOCK_DEV_MODE", reason: "dev_mode_required" }]);
  expect(problemsOf({ GRAMSTOCK_DEV_MODE: "true" })).toEqual([{ setting: "GRAMSTOCK_DEV_MODE", reason: "dev_mode_required" }]);
});

test("a bad port, database URL, locale or time zone is refused, every one named", () => {
  const problems = problemsOf({
    ...GOOD,
    GRAMSTOCK_BACKEND_PORT: "70000",
    DATABASE_URL: "postgres://nope",
    GRAMSTOCK_DEV_LOCALE: "not a locale",
    GRAMSTOCK_DEV_TIME_ZONE: "Mars/Olympus",
  });
  expect(problems.map((problem) => problem.setting).sort()).toEqual(["DATABASE_URL", "GRAMSTOCK_BACKEND_PORT", "GRAMSTOCK_DEV_LOCALE", "GRAMSTOCK_DEV_TIME_ZONE"]);
  expect(problems.find((problem) => problem.setting === "DATABASE_URL")?.reason).toBe("database_url_must_be_a_file");
});

test("the Open Food Facts server is the public one unless set, and must be an http(s) address", () => {
  expect(loadConfig(GOOD).openFoodFactsUrl).toBe("https://world.openfoodfacts.org");
  expect(loadConfig({ ...GOOD, GRAMSTOCK_OPEN_FOOD_FACTS_URL: "https://world.openfoodfacts.net/" }).openFoodFactsUrl).toBe("https://world.openfoodfacts.net");
  expect(problemsOf({ ...GOOD, GRAMSTOCK_OPEN_FOOD_FACTS_URL: "ftp://example.test" }).map((problem) => problem.setting)).toEqual(["GRAMSTOCK_OPEN_FOOD_FACTS_URL"]);
  expect(problemsOf({ ...GOOD, GRAMSTOCK_OPEN_FOOD_FACTS_URL: "nope" }).map((problem) => problem.setting)).toEqual(["GRAMSTOCK_OPEN_FOOD_FACTS_URL"]);
});

test("USDA's foods are read from a file beside the database unless set elsewhere", () => {
  expect(loadConfig(GOOD).usdaDatabasePath).toBe("./usda-fdc.sqlite");
  expect(loadConfig({ ...GOOD, GRAMSTOCK_USDA_DATABASE_URL: "file:/tmp/foods.sqlite" }).usdaDatabasePath).toBe("/tmp/foods.sqlite");
  expect(problemsOf({ ...GOOD, GRAMSTOCK_USDA_DATABASE_URL: "nope" }).map((problem) => problem.setting)).toEqual(["GRAMSTOCK_USDA_DATABASE_URL"]);
});

test("the wait between Open Food Facts lookups keeps its rate limit unless set lower, and must be a whole number of milliseconds", () => {
  expect(loadConfig(GOOD).openFoodFactsGapMs).toBe(4000);
  expect(loadConfig({ ...GOOD, GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS: "0" }).openFoodFactsGapMs).toBe(0);
  expect(problemsOf({ ...GOOD, GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS: "-1" }).map((problem) => problem.setting)).toEqual(["GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS"]);
  expect(problemsOf({ ...GOOD, GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS: "1.5" }).map((problem) => problem.setting)).toEqual(["GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS"]);
});

test("a database can be a file path or kept in memory", () => {
  expect(loadConfig({ ...GOOD, DATABASE_URL: "file:/data/g.sqlite" }).databasePath).toBe("/data/g.sqlite");
  expect(loadConfig({ ...GOOD, DATABASE_URL: "file::memory:" }).databasePath).toBe(":memory:");
});

test("K: without a key no AI provider is set up; with one its model is optional", () => {
  expect(loadConfig({ GRAMSTOCK_DEV_MODE: "1" }).ai).toBeNull();
  expect(loadConfig({ GRAMSTOCK_DEV_MODE: "1", GRAMSTOCK_AI_API_KEY: "test-key-not-real" }).ai).toEqual({ apiKey: "test-key-not-real", model: undefined });
});
