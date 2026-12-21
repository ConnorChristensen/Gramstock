// The stock module's rules (docs/features/c-expiry-defaults, d-stock). It talks to its own storage only
// through the storage port, and to the catalog only through the catalog's contract, so any adapter that
// passes the storage suite and any catalog that keeps its contract work.
// Every operation takes the request context (ERD section 12): it works on the context's household only
// and needs `stock:read` or `stock:write`. Every write runs in one transaction and is repeat-safe: the
// caller chooses the IDs (ERD rule 6.9). Events come with the HTTP server (milestone 3).
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import { timestampFromMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { addOperations } from "./add-packages.ts";
import type { AddOperations } from "./add-packages.ts";
import { availabilityOperations } from "./availability.ts";
import type { AvailabilityOperations } from "./availability.ts";
import { stateOperations } from "./change-state.ts";
import type { StateOperations } from "./change-state.ts";
import { readOperations } from "./read-packages.ts";
import type { ReadOperations } from "./read-packages.ts";
import { removeOperations } from "./remove-packages.ts";
import type { RemoveOperations } from "./remove-packages.ts";
import { settingsOperations } from "./stock-settings.ts";
import type { SettingsOperations } from "./stock-settings.ts";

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

/** What is built so far; widens to `Stock` as the milestone's operations arrive. */
export type StockSoFar = SettingsOperations & AddOperations & StateOperations & RemoveOperations & ReadOperations & AvailabilityOperations;

export function createStock(options: StockOptions): StockSoFar {
  const deps = { storage: options.storage, catalog: options.catalog, now: options.now ?? systemNow };
  return { ...settingsOperations(deps), ...addOperations(deps), ...stateOperations(deps), ...removeOperations(deps), ...readOperations(deps), ...availabilityOperations(deps) };
}
