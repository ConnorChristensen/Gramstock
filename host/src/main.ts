// Starts the host: reads and checks the settings, opens and migrates the database, wires the modules to
// their SQLite storage (stock and recipes on the real catalog, through the catalog's contract), makes the
// household if there is none yet, and serves HTTP.
// `bun run dev` runs it in development mode.
import { createAi } from "@gramstock/ai/ai";
import { createAnthropicProvider } from "@gramstock/ai-anthropic/anthropic-provider";
import type { AiProvider } from "@gramstock/ai-contract/provider";
import { createSqliteStorage as createAiStorage } from "@gramstock/ai-sqlite/sqlite-storage";
import { createCatalog } from "@gramstock/catalog/catalog";
import { createSqliteStorage as createCatalogStorage } from "@gramstock/catalog-sqlite/sqlite-storage";
import { createIdentity } from "@gramstock/identity/identity";
import { createSqliteStorage as createIdentityStorage } from "@gramstock/identity-sqlite/sqlite-storage";
import { CountryCode } from "@gramstock/identity-contract/records";
import { createNutrition } from "@gramstock/nutrition/nutrition";
import { createSqliteStorage as createNutritionStorage } from "@gramstock/nutrition-sqlite/sqlite-storage";
import { createPlanner } from "@gramstock/planner/planner";
import { createSqliteStorage as createPlannerStorage } from "@gramstock/planner-sqlite/sqlite-storage";
import { createRecipes } from "@gramstock/recipes/recipes";
import { createSqliteStorage as createRecipesStorage } from "@gramstock/recipes-sqlite/sqlite-storage";
import { createShopping } from "@gramstock/shopping/shopping";
import { createSqliteStorage as createShoppingStorage } from "@gramstock/shopping-sqlite/sqlite-storage";
import { createStock } from "@gramstock/stock/stock";
import { createSqliteStorage as createStockStorage } from "@gramstock/stock-sqlite/sqlite-storage";
import { createOpenFoodFacts } from "@gramstock/open-food-facts/open-food-facts";
import type { BarcodeLookupPort } from "@gramstock/shared/barcode-lookup";
import { localDateOf, timestampFromMillis } from "@gramstock/shared/dates";
import type { Locale } from "@gramstock/shared/request-context";
import { createSerializer } from "@gramstock/shared/serializer";
import { createApp } from "./app.ts";
import { ConfigError, loadConfig } from "./config.ts";
import type { HostConfig } from "./config.ts";
import { migrateAll, openDatabase } from "./database.ts";
import type { HostDatabase } from "./database.ts";
import { DEV_PERSON, devContext } from "./dev-context.ts";
import { passwords } from "./passwords.ts";
import { openUsdaFoods } from "./usda.ts";
import { createWorkflows } from "./workflows.ts";
import { version } from "../package.json" with { type: "json" };

/** A new household's country: the region of the language (`nl` is `NL`), else the language's usual one (`es-419` is `ES`). */
function countryOf(locale: Locale): CountryCode {
  const tag = new Intl.Locale(locale);
  const region = CountryCode.safeParse(tag.maximize().region);
  return region.success ? region.data : CountryCode.parse(new Intl.Locale(tag.language).maximize().region);
}

/** Everything the host runs on: the database, the modules wired together, and the HTTP app. */
export async function createHost(
  config: HostConfig,
  db: HostDatabase = openDatabase(config.databasePath),
  /** Tests pass a fake; otherwise unknown barcodes go to Open Food Facts. */
  lookup: BarcodeLookupPort = createOpenFoodFacts({ baseUrl: config.openFoodFactsUrl, minGapMs: config.openFoodFactsGapMs, version, fetch: (url, init) => fetch(url, init), sleep: (milliseconds) => Bun.sleep(milliseconds) }),
  /** Tests stop a workflow partway with this. */
  checkpoint?: (at: string) => void,
  /** The time, in milliseconds. Tests move it. */
  now: () => number = Date.now,
  /** Who AI helpers ask (K). Null: none is set up, and everything else works the same. Tests pass a fake. */
  provider: AiProvider | null = config.ai === null ? null : createAnthropicProvider(config.ai),
) {
  const clock = () => timestampFromMillis(now());
  migrateAll(db);
  // One connection, so one serializer: transactions of different modules wait for each other.
  const serialize = createSerializer();
  const identity = createIdentity({ storage: createIdentityStorage(db, { serialize }), passwords, sleep: (milliseconds) => Bun.sleep(milliseconds) });
  const catalog = createCatalog({ storage: createCatalogStorage(db, { serialize }) });
  const stock = createStock({ storage: createStockStorage(db, { serialize }), catalog });
  const recipes = createRecipes({ storage: createRecipesStorage(db, { serialize }), catalog, stock });
  // Until there is a first run (J1), the household and the development person are made from the settings, once.
  await identity.setUp({
    household: { name: config.devHouseholdName, time_zone: config.devTimeZone, locale: config.devLocale, country: countryOf(config.devLocale) },
    person: { id: DEV_PERSON, display_name: config.devPersonName },
  });
  /** Read for each request, so a change to the household counts at once. */
  const contextOf = async () => {
    const facts = await identity.contextFacts(DEV_PERSON);
    if (facts === null) {
      throw new Error("the development person isn't in the household");
    }
    return devContext(config.devLocale, facts);
  };
  const nutrition = createNutrition({ storage: createNutritionStorage(db, { serialize }), catalog, identity, stock, recipes, now: clock });
  // People who already had nutrition on get the guideline's limits too (I2).
  await nutrition.fillGuidelines(await contextOf());
  // F10: no day before this one is ever saved. Noted once, at the first start that knows about it.
  await nutrition.startSaving(await contextOf(), { today: localDateOf(clock(), (await contextOf()).time_zone) });
  const planner = createPlanner({ storage: createPlannerStorage(db, { serialize }), catalog, identity, recipes, nutrition, now: clock });
  const shopping = createShopping({ storage: createShoppingStorage(db, { serialize }), catalog, stock, now: clock });
  // K: what is asked and answered is never logged, only how a call went.
  const ai = createAi({ storage: createAiStorage(db, { serialize }), catalog, recipes, provider, now: clock, log: (call) => {
    console.log(`ai: ${call.outcome} after ${String(call.milliseconds)} ms${call.usage === null ? "" : `, ${String(call.usage.input_tokens)} tokens in, ${String(call.usage.output_tokens)} out`}`);
  } });
  // The plan starts with slots and a week that fit the household as it is now.
  const household = await identity.getHousehold(await contextOf());
  await planner.setUp({ locale: household.locale, country: household.country });
  // B20: the household has its special categories.
  await catalog.setUp({ locale: household.locale });
  // What the catalog changed while stock wasn't listening (ERD section 12).
  await stock.followCatalog(await contextOf());
  const workflows = createWorkflows({ db, serialize, recipes, stock, planner, nutrition, checkpoint, now });
  const foodLookup = openUsdaFoods(config.usdaDatabasePath);
  const app = createApp({ db, identity, catalog, stock, recipes, nutrition, planner, shopping, ai, workflows, lookup, foodLookup, contextOf });
  return { app, identity, catalog, stock, recipes, nutrition, planner, shopping, ai, workflows, lookup, foodLookup, db, contextOf };
}

/** K7: how long an answer that waits for AI may take, in seconds. Bun otherwise ends a quiet connection after 10. */
const AI_WAIT_SECONDS = 150;

export function serveHost(app: Awaited<ReturnType<typeof createHost>>["app"], hostname: string, port: number) {
  return Bun.serve({
    hostname,
    port,
    fetch: (request, server) => {
      if (new URL(request.url).pathname === "/ai/recipe-imports") {
        server.timeout(request, AI_WAIT_SECONDS);
      }
      return app.fetch(request);
    },
  });
}

/** What the previous run of this file left to end, when `bun --hot` ran it again in the same process. */
declare global {
  var __gramstockRun: { end?: () => void } | undefined;
}
const previousRun = (globalThis.__gramstockRun ??= {});

if (import.meta.main) {
  try {
    const config = loadConfig(Bun.env);
    const { app, identity, catalog, stock, recipes, nutrition, planner, shopping, ai, workflows, db, contextOf } = await createHost(config);
    // Runs cut short by the last stop are finished before anything is served (ERD section 12); one that fails
    // again is retried once a minute, backing off.
    await workflows.resume("all");
    // Days that ended while the host was stopped are saved now, and later ones within a minute of their end (F10).
    await workflows.saveDays(await contextOf());
    const resumeTimer = setInterval(() => {
      void workflows.resume("due").catch(console.error);
      void contextOf().then((context) => workflows.saveDays(context)).catch(console.error);
      void contextOf().then((context) => stock.followCatalog(context)).catch(console.error);
    }, 60_000);
    resumeTimer.unref();
    // Events older than 30 days are deleted (ERD section 12): at start, then once a day.
    const prune = async () => {
      const deleted = (await identity.pruneEvents()) + (await catalog.pruneEvents()) + (await stock.pruneEvents()) + (await recipes.pruneEvents()) + (await nutrition.pruneEvents()) + (await planner.pruneEvents()) + (await shopping.pruneEvents()) + (await ai.pruneEvents());
      if (deleted > 0) {
        console.log(`deleted ${String(deleted)} events older than 30 days`);
      }
    };
    await prune();
    const pruneTimer = setInterval(() => void prune().catch(console.error), 86_400_000);
    pruneTimer.unref();
    // `bun --hot` runs this file again on every change, in the same process: the previous run's timer and database connection
    // are ended here, so they don't pile up. (Bun does not call `import.meta.hot.dispose` for the entry file.)
    previousRun.end?.();
    previousRun.end = () => {
      clearInterval(pruneTimer);
      clearInterval(resumeTimer);
      db.$client.close();
    };
    const server = serveHost(app, config.host, config.port);
    console.log(`gramstock host (development mode: one fixed person, no sign-in) on http://${server.hostname ?? config.host}:${String(server.port)}, database ${config.databasePath}`);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error("gramstock host: not started, a setting is wrong:");
      for (const problem of error.problems) {
        console.error(`  ${problem.setting}: ${problem.reason}`);
      }
      process.exit(1);
    }
    throw error;
  }
}
