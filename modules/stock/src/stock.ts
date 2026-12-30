// The stock module's rules (docs/features/c-expiry-defaults, d-stock). It talks to its own storage only
// through the storage port, and to the catalog only through the catalog's contract, so any adapter that
// passes the storage suite and any catalog that keeps its contract work.
// Every operation takes the request context (ERD section 12): it needs `stock:read` or `stock:write`. Every write runs in one transaction and is repeat-safe: the
// caller chooses the IDs (ERD rule 6.8). Every change anyone can see saves an event in that same transaction (rule 6.11); a repeated request that changes nothing saves none.
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { timestampFromMillis } from "@gramstock/shared/dates";
import { timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import type { RequestContext } from "@gramstock/shared/request-context";
import { addOperations } from "./add-packages.ts";
import { availabilityOperations } from "./availability.ts";
import { correctOperations } from "./correct-package.ts";
import { cookingOperations } from "./cooking.ts";
import { eventOf } from "./events.ts";
import { expiryOperations } from "./expiry.ts";
import { keepStockedOperations } from "./keep-stocked.ts";
import { followOperations } from "./follow-catalog.ts";
import { stateOperations } from "./change-state.ts";
import { readOperations } from "./read-packages.ts";
import { recentScanOperations } from "./recent-scans.ts";
import { removeOperations } from "./remove-packages.ts";
import { shelfLifeOperations } from "./shelf-lives.ts";
import { settingsOperations } from "./stock-settings.ts";
import { parseInput, requirePermission } from "./support.ts";

export interface StockOptions {
  readonly storage: StockStorage;
  /** The catalog, by its contract: the real module in one process, a client for it otherwise. */
  readonly catalog: CatalogForStock;
  /** The clock; tests pass a fixed one. */
  readonly now?: () => Timestamp;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

/** Stock, plus what only the host calls: following the catalog's events and the retention of its own (ERD section 12). */
export interface StockModule extends Stock {
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
  /** Handles the catalog's events since the last one handled. */
  followCatalog(context: RequestContext): Promise<void>;
}

export function createStock(options: StockOptions): StockModule {
  const deps = { storage: options.storage, catalog: options.catalog, now: options.now ?? systemNow };
  const { storage, now } = deps;
  const availability = availabilityOperations(deps);
  return {
    ...settingsOperations(deps),
    ...shelfLifeOperations(deps),
    ...addOperations(deps),
    ...stateOperations(deps),
    ...removeOperations(deps),
    ...correctOperations(deps),
    ...recentScanOperations(deps),
    ...readOperations(deps),
    ...availability,
    ...keepStockedOperations({ ...deps, available: (context, input) => availability.availableMany(context, input) }),
    ...cookingOperations(deps),
    ...expiryOperations(deps),
    ...followOperations(deps),

    async listEvents(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(ListEventsInput, raw);
      const rows = await storage.transaction((tx) => tx.listEvents(input.after, input.limit));
      return rows.map(eventOf);
    },

    pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
