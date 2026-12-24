// Starts the host: reads and checks the settings, opens and migrates the database, wires the modules to
// their SQLite storage (stock and recipes on the real catalog, through the catalog's contract) and serves HTTP.
// `bun run dev` runs it in development mode.
import { createCatalog } from "@gramstock/catalog/catalog";
import { createSqliteStorage as createCatalogStorage } from "@gramstock/catalog-sqlite/sqlite-storage";
import { createRecipes } from "@gramstock/recipes/recipes";
import { createSqliteStorage as createRecipesStorage } from "@gramstock/recipes-sqlite/sqlite-storage";
import { createStock } from "@gramstock/stock/stock";
import { createSqliteStorage as createStockStorage } from "@gramstock/stock-sqlite/sqlite-storage";
import { createOpenFoodFacts } from "@gramstock/open-food-facts/open-food-facts";
import type { BarcodeLookupPort } from "@gramstock/shared/barcode-lookup";
import { createSerializer } from "@gramstock/shared/serializer";
import { createApp } from "./app.ts";
import { ConfigError, loadConfig } from "./config.ts";
import type { HostConfig } from "./config.ts";
import { migrateAll, openDatabase } from "./database.ts";
import type { HostDatabase } from "./database.ts";
import { devContext } from "./dev-context.ts";
import { createWorkflows } from "./workflows.ts";
import { version } from "../package.json" with { type: "json" };

/** Everything the host runs on: the database, the modules wired together, and the HTTP app. */
export function createHost(
  config: HostConfig,
  db: HostDatabase = openDatabase(config.databasePath),
  /** Tests pass a fake; otherwise unknown barcodes go to Open Food Facts. */
  lookup: BarcodeLookupPort = createOpenFoodFacts({ baseUrl: config.openFoodFactsUrl, minGapMs: config.openFoodFactsGapMs, version, fetch: (url, init) => fetch(url, init), sleep: (milliseconds) => Bun.sleep(milliseconds) }),
  /** Tests stop a workflow partway with this. */
  checkpoint?: (at: string) => void,
) {
  migrateAll(db);
  // One connection, so one serializer: transactions of different modules wait for each other.
  const serialize = createSerializer();
  const catalog = createCatalog({ storage: createCatalogStorage(db, { serialize }) });
  const stock = createStock({ storage: createStockStorage(db, { serialize }), catalog });
  const recipes = createRecipes({ storage: createRecipesStorage(db, { serialize }), catalog, stock });
  const context = devContext(config.devLocale, config.devTimeZone);
  const workflows = createWorkflows({ db, serialize, recipes, stock, checkpoint });
  const app = createApp({ db, catalog, stock, recipes, workflows, lookup, contextOf: () => Promise.resolve(context) });
  return { app, catalog, stock, recipes, workflows, lookup, db };
}

/** What the previous run of this file left to end, when `bun --hot` ran it again in the same process. */
declare global {
  var __gramstockRun: { end?: () => void } | undefined;
}
const previousRun = (globalThis.__gramstockRun ??= {});

if (import.meta.main) {
  try {
    const config = loadConfig(Bun.env);
    const { app, catalog, stock, recipes, workflows, db } = createHost(config);
    // Runs cut short by the last stop are finished before anything is served (ERD section 12); one that fails
    // again is retried once a minute, backing off.
    await workflows.resume("all");
    const resumeTimer = setInterval(() => void workflows.resume("due").catch(console.error), 60_000);
    resumeTimer.unref();
    // Events older than 30 days are deleted (ERD section 12): at start, then once a day.
    const prune = async () => {
      const deleted = (await catalog.pruneEvents()) + (await stock.pruneEvents()) + (await recipes.pruneEvents());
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
    const server = Bun.serve({ hostname: config.host, port: config.port, fetch: app.fetch });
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
