// End-to-end tests (ERD section 13, rule 8): the real host (development mode, an empty in-memory database) and the real web app, driven in a
// browser in English, Dutch and the two pseudo-locales, and at phone width. The ports differ from the development servers', so both can run.
import { defineConfig, devices } from "@playwright/test";

const HOST_PORT = 3100;
const WEB_PORT = 3101;
const STUB_PORT = 3102;
/** The nutrition tests' own host, and the web app in front of it. */
const NUTRITION_HOST_PORT = 3103;
const NUTRITION_WEB_PORT = 3104;
/** The sign-in tests' own host, which is not in development mode, and their own build of the web app in front of it. */
const ACCOUNTS_HOST_PORT = 3105;
const ACCOUNTS_WEB_PORT = 3106;
export const ACCOUNTS_WEB_URL = `http://127.0.0.1:${String(ACCOUNTS_WEB_PORT)}`;
/** What the host and `bun run account:link` both need: they share a database file, made fresh for each run. */
const ACCOUNTS_DATABASE = "e2e/accounts.sqlite";
export const ACCOUNTS_HOST_ENV = {
  NODE_ENV: "test",
  DATABASE_URL: `file:${ACCOUNTS_DATABASE}`,
  GRAMSTOCK_PUBLIC_URL: ACCOUNTS_WEB_URL,
  GRAMSTOCK_BACKEND_PORT: String(ACCOUNTS_HOST_PORT),
};
export const HOST_URL = `http://127.0.0.1:${String(HOST_PORT)}`;
export const NUTRITION_HOST_URL = `http://127.0.0.1:${String(NUTRITION_HOST_PORT)}`;

const LOCALES = ["en", "nl", "en-XA", "en-XB"] as const;

const BROWSERS = [
  ...LOCALES.map((locale) => ({ name: locale, use: { ...devices["Desktop Chrome"], locale } })),
  // A phone, where details open in a modal instead of beside the list.
  { name: "phone", use: { ...devices["Pixel 7"], locale: "en" } },
];

const NUTRITION_TESTS = "**/nutrition*.e2e.ts";
const ACCOUNTS_TESTS = "**/accounts*.e2e.ts";

/** A made-up stand-in for the download of USDA's foods. */
const USDA_DATABASE = "e2e/usda-fdc.sqlite";

/** A host in development mode with an empty in-memory database. */
function host(port: number, first = "") {
  return {
    command: `${first}bun host/src/main.ts`,
    cwd: "..",
    env: {
      // Bun then reads `.env.test` and leaves `.env.local` alone.
      NODE_ENV: "test",
      GRAMSTOCK_DEV_MODE: "1",
      DATABASE_URL: "file::memory:",
      GRAMSTOCK_USDA_DATABASE_URL: `file:${USDA_DATABASE}`,
      GRAMSTOCK_BACKEND_PORT: String(port),
      GRAMSTOCK_DEV_LOCALE: "en-US",
      GRAMSTOCK_OPEN_FOOD_FACTS_URL: `http://127.0.0.1:${String(STUB_PORT)}`,
      // The stand-in has no rate limit, and five projects look barcodes up at once.
      GRAMSTOCK_OPEN_FOOD_FACTS_GAP_MS: "0",
    },
    url: `http://127.0.0.1:${String(port)}/catalog/browse`,
    reuseExistingServer: false,
  };
}

export default defineConfig({
  testDir: "tests",
  // Not `*.spec.ts` or `*.test.ts`: `bun test` would run those.
  testMatch: "**/*.e2e.ts",
  // Every test seeds its own foods under a name of its own, so tests share the one database without meeting.
  fullyParallel: true,
  forbidOnly: true,
  reporter: "list",
  timeout: 60_000,
  use: { baseURL: `http://127.0.0.1:${String(WEB_PORT)}`, trace: "retain-on-failure" },
  projects: [
    ...BROWSERS.map((project) => ({ ...project, testIgnore: [NUTRITION_TESTS, ACCOUNTS_TESTS] })),
    // The same five again for nutrition, one after another: they share one person, whose switch changes every screen.
    ...BROWSERS.map((project, index) => ({
      name: `nutrition-${project.name}`,
      use: { ...project.use, baseURL: `http://127.0.0.1:${String(NUTRITION_WEB_PORT)}` },
      testMatch: NUTRITION_TESTS,
      dependencies: BROWSERS.slice(index - 1, index).map((before) => `nutrition-${before.name}`),
    })),
    // And for signing in, one after another: the server's link is for the one organiser they share.
    ...BROWSERS.map((project, index) => ({
      name: `accounts-${project.name}`,
      use: { ...project.use, baseURL: ACCOUNTS_WEB_URL },
      testMatch: ACCOUNTS_TESTS,
      dependencies: BROWSERS.slice(index - 1, index).map((before) => `accounts-${before.name}`),
    })),
  ],
  webServer: [
    {
      // Open Food Facts' stand-in: the run never reaches the real service.
      command: "bun e2e/stub/open-food-facts.ts",
      cwd: "..",
      env: { NODE_ENV: "test", STUB_PORT: String(STUB_PORT) },
      url: `http://127.0.0.1:${String(STUB_PORT)}/ready`,
      reuseExistingServer: false,
    },
    host(HOST_PORT),
    // Only the nutrition tests search USDA's foods.
    host(NUTRITION_HOST_PORT, `bun e2e/stub/usda-database.ts ${USDA_DATABASE} && `),
    {
      // A production build, as a household runs it (and the development server blocks its own scripts when opened by IP address).
      command: `node node_modules/next/dist/bin/next build && node node_modules/next/dist/bin/next start -p ${String(WEB_PORT)}`,
      cwd: "../web",
      env: { GRAMSTOCK_BACKEND_URL: HOST_URL, GRAMSTOCK_WEB_DIST: ".next-e2e" },
      url: `http://127.0.0.1:${String(WEB_PORT)}/stock`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
    {
      command: "bun e2e/stub/second-web.ts",
      cwd: "..",
      env: { NODE_ENV: "test", PROXY_PORT: String(NUTRITION_WEB_PORT), WEB_URL: `http://127.0.0.1:${String(WEB_PORT)}`, API_URL: NUTRITION_HOST_URL },
      // Last: it is up once the web app behind it is, and Playwright starts these in order.
      url: `http://127.0.0.1:${String(NUTRITION_WEB_PORT)}/settings`,
      reuseExistingServer: false,
    },
    {
      command: `rm -f ${ACCOUNTS_DATABASE} ${ACCOUNTS_DATABASE}-wal ${ACCOUNTS_DATABASE}-shm && bun host/src/main.ts`,
      cwd: "..",
      env: ACCOUNTS_HOST_ENV,
      // Refused without a session, which says it is up.
      url: `http://127.0.0.1:${String(ACCOUNTS_HOST_PORT)}/modules`,
      reuseExistingServer: false,
    },
    {
      command: `node node_modules/next/dist/bin/next build && node node_modules/next/dist/bin/next start -p ${String(ACCOUNTS_WEB_PORT)}`,
      cwd: "../web",
      env: { GRAMSTOCK_BACKEND_URL: `http://127.0.0.1:${String(ACCOUNTS_HOST_PORT)}`, GRAMSTOCK_WEB_DIST: ".next-e2e-accounts" },
      url: `${ACCOUNTS_WEB_URL}/sign-in`,
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
