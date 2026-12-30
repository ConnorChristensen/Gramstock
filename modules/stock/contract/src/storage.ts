// Stock's storage port (ERD section 2): the reads and writes the module needs, in its own terms, and
// nothing about any database. An adapter implements it for one database and must pass the storage test
// suite (`storage-suite.ts`). Everything goes through `transaction`, so a call that writes several rows
// (a multipack's packages and their movements) is all or nothing.
// Rules every adapter follows: an `insert` of a row
// that exists (same key) throws `StorageConflict`; an `update` of a missing row throws `StorageNotFound`;
// rows returned are copies, so changing one changes nothing stored; lists come back ordered by ID, which
// is creation order for UUIDv7.
import type { Timestamp } from "@gramstock/shared/dates";
import type { ModuleName } from "@gramstock/shared/request-context";
import type { EventRecord } from "@gramstock/shared/events";
import type { CookId, EventId, FoodId, MovementId, PackageId, ShelfLifeId, UnknownScanId } from "@gramstock/shared/ids";
import type {
  FoodShelfLifeRecord,
  HouseholdSettingsRecord,
  KeepStockedRecord,
  MovementRecord,
  PackageRecord,
  ShelfLifeRecord,
  ShortfallRecord,
  UnknownScanRecord,
  UntrackedFoodRecord,
} from "./records.ts";

/** An insert would duplicate a key (a package ID, a movement ID, a not-stocked food…). */
export class StorageConflict extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`conflict in ${table}`);
    this.table = table;
    this.name = "StorageConflict";
  }
}

/** An update named a row that doesn't exist. */
export class StorageNotFound extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`not found in ${table}`);
    this.table = table;
    this.name = "StorageNotFound";
  }
}

/** Which packages to list. */
export interface PackageQuery {
  /** Only these products; null for every product. */
  readonly productIds: readonly FoodId[] | null;
  /** Only packages not yet removed. */
  readonly liveOnly: boolean;
}

/** Which shortfalls to list: only those of one cook or of these foods, or all for null. */
export interface ShortfallQuery {
  readonly cookId: CookId | null;
  readonly foodIds: readonly FoodId[] | null;
  readonly unresolvedOnly: boolean;
}

/** The operations inside one transaction. */
export interface StockTransaction {
  getPackage(id: PackageId): Promise<PackageRecord | null>;
  listPackages(query: PackageQuery): Promise<PackageRecord[]>;
  /** The leftovers of a cook, removed ones too. */
  listCookPackages(cookId: CookId): Promise<PackageRecord[]>;
  insertPackage(row: PackageRecord): Promise<void>;
  updatePackage(row: PackageRecord): Promise<void>;

  getMovement(id: MovementId): Promise<MovementRecord | null>;
  /** A package's movements, oldest first. */
  listMovements(packageId: PackageId): Promise<MovementRecord[]>;
  insertMovement(row: MovementRecord): Promise<void>;
  /** The movements of a cook, oldest first. */
  listCookMovements(cookId: CookId): Promise<MovementRecord[]>;

  listShortfalls(query: ShortfallQuery): Promise<ShortfallRecord[]>;
  insertShortfall(row: ShortfallRecord): Promise<void>;
  updateShortfall(row: ShortfallRecord): Promise<void>;
  /** The `add` movements that happened at `since` or later. */
  listAddsSince(since: Timestamp): Promise<MovementRecord[]>;

  getUnknownScan(id: UnknownScanId): Promise<UnknownScanRecord | null>;
  insertUnknownScan(row: UnknownScanRecord): Promise<void>;
  /** The unknown scans that happened at `since` or later. */
  listUnknownScansSince(since: Timestamp): Promise<UnknownScanRecord[]>;
  /** Deletes the unknown scans that happened before `cutoff`. */
  deleteUnknownScansBefore(cutoff: Timestamp): Promise<void>;

  /** A named shelf life or a product's own values. */
  getShelfLife(id: ShelfLifeId): Promise<ShelfLifeRecord | null>;
  /** Every one, products' own values too. */
  listShelfLives(): Promise<ShelfLifeRecord[]>;
  /** Inserts or replaces the row. */
  putShelfLife(row: ShelfLifeRecord): Promise<void>;
  /** Removes the row; false if there was none. */
  deleteShelfLife(id: ShelfLifeId): Promise<boolean>;

  getFoodShelfLife(foodId: FoodId): Promise<FoodShelfLifeRecord | null>;
  /** The picks of every product that has one. */
  listFoodShelfLives(): Promise<FoodShelfLifeRecord[]>;
  /** Inserts or replaces the food's row. */
  putFoodShelfLife(row: FoodShelfLifeRecord): Promise<void>;
  /** Removes the row; false if there was none. */
  deleteFoodShelfLife(foodId: FoodId): Promise<boolean>;

  getHouseholdSettings(): Promise<HouseholdSettingsRecord | null>;
  /** Inserts or replaces the household's row. */
  putHouseholdSettings(row: HouseholdSettingsRecord): Promise<void>;

  /** The minimum of a category (B9), one at most per food. */
  getKeepStocked(foodId: FoodId): Promise<KeepStockedRecord | null>;
  listKeepStocked(): Promise<KeepStockedRecord[]>;
  insertKeepStocked(row: KeepStockedRecord): Promise<void>;
  updateKeepStocked(row: KeepStockedRecord): Promise<void>;
  /** Removes the row; false if there was none. */
  deleteKeepStocked(foodId: FoodId): Promise<boolean>;

  getUntrackedFood(foodId: FoodId): Promise<UntrackedFoodRecord | null>;
  insertUntrackedFood(row: UntrackedFoodRecord): Promise<void>;
  /** Removes the row; false if there was none. */
  deleteUntrackedFood(foodId: FoodId): Promise<boolean>;

  /** The last event of `source`'s that stock handled; null if none yet (ERD section 12). */
  getLastHandled(source: ModuleName): Promise<EventId | null>;
  putLastHandled(source: ModuleName, id: EventId): Promise<void>;

  /** Saves an event with the change that caused it (ERD section 12). */
  insertEvent(row: EventRecord): Promise<void>;
  /** The events after `after` (all of them if null), oldest first, at most `limit`. */
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`; returns how many (retention, ERD section 12). */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface StockStorage {
  /**
   * Runs `work` as one transaction. If it throws, nothing it wrote is kept and the error is passed on.
   * Transactions don't see each other's half-done work.
   */
  transaction<Result>(work: (tx: StockTransaction) => Promise<Result>): Promise<Result>;
}
