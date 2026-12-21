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
    GRAMSTOCK_PORT: "70000",
    DATABASE_URL: "postgres://nope",
    GRAMSTOCK_DEV_LOCALE: "not a locale",
    GRAMSTOCK_DEV_TIME_ZONE: "Mars/Olympus",
  });
  expect(problems.map((problem) => problem.setting).sort()).toEqual(["DATABASE_URL", "GRAMSTOCK_DEV_LOCALE", "GRAMSTOCK_DEV_TIME_ZONE", "GRAMSTOCK_PORT"]);
  expect(problems.find((problem) => problem.setting === "DATABASE_URL")?.reason).toBe("database_url_must_be_a_file");
});

test("a database can be a file path or kept in memory", () => {
  expect(loadConfig({ ...GOOD, DATABASE_URL: "file:/data/g.sqlite" }).databasePath).toBe("/data/g.sqlite");
  expect(loadConfig({ ...GOOD, DATABASE_URL: "file::memory:" }).databasePath).toBe(":memory:");
});
