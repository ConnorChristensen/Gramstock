// The catalog's storage port (ERD section 2): the reads and writes the module needs, in its own terms,
// and nothing about any database. An adapter implements it for one database and must pass the storage
// test suite (`storage-suite.ts`). Everything goes through `transaction`, so a call that writes several
// rows (a food and its new categories and edges, B16) is all or nothing.
// Rules every adapter follows: an `insert` of a row
// that exists (same key) throws `StorageConflict`; an `update` or `delete` of a missing row throws
// `StorageNotFound`; rows returned are copies, so changing one changes nothing stored.
import type { Timestamp } from "@gramstock/shared/dates";
import type { EventRecord } from "@gramstock/shared/events";
import type { EventId, FoodId, PersonId } from "@gramstock/shared/ids";
import type {
  Barcode,
  BarcodeRecord,
  ExternalRefRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  PersonSettingsRecord,
  ProductRecord,
  SettingKey,
} from "./records.ts";

/** An insert would duplicate a key (a food ID, a household's barcode, a membership edge). */
export class StorageConflict extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`conflict in ${table}`);
    this.table = table;
    this.name = "StorageConflict";
  }
}

/** An update or delete named a row that doesn't exist. */
export class StorageNotFound extends Error {
  readonly table: string;
  constructor(table: string) {
    super(`not found in ${table}`);
    this.table = table;
    this.name = "StorageNotFound";
  }
}

/** The operations inside one transaction. */
export interface CatalogTransaction {
  getFood(id: FoodId): Promise<FoodRecord | null>;
  /** Every food, archived ones included, in no particular order. */
  listFoods(): Promise<FoodRecord[]>;
  insertFood(row: FoodRecord): Promise<void>;
  updateFood(row: FoodRecord): Promise<void>;

  getProduct(foodId: FoodId): Promise<ProductRecord | null>;
  insertProduct(row: ProductRecord): Promise<void>;
  updateProduct(row: ProductRecord): Promise<void>;

  /** The edges that put `memberId` inside a category: its parents. */
  listParents(memberId: FoodId): Promise<MembershipRecord[]>;
  /** The edges from `categoryId` to what is inside it. */
  listMembers(categoryId: FoodId): Promise<MembershipRecord[]>;
  /** Every edge of the household, in no particular order. */
  listMemberships(): Promise<MembershipRecord[]>;
  insertMembership(row: MembershipRecord): Promise<void>;
  /** Removes the edge; false if there was none. */
  deleteMembership(categoryId: FoodId, memberId: FoodId): Promise<boolean>;

  getBarcode(barcode: Barcode): Promise<BarcodeRecord | null>;
  listBarcodes(productId: FoodId): Promise<BarcodeRecord[]>;
  listAllBarcodes(): Promise<BarcodeRecord[]>;
  insertBarcode(row: BarcodeRecord): Promise<void>;
  /** Removes the barcode; false if there was none. */
  deleteBarcode(barcode: Barcode): Promise<boolean>;

  /** The food's references, by source and then ID there. */
  listExternalRefs(foodId: FoodId): Promise<ExternalRefRecord[]>;
  /** Every food's references, in no particular order. */
  listAllExternalRefs(): Promise<ExternalRefRecord[]>;
  /** A food has one row per source and ID there. */
  insertExternalRef(row: ExternalRefRecord): Promise<void>;
  updateExternalRef(row: ExternalRefRecord): Promise<void>;

  getInheritanceChoice(foodId: FoodId, key: SettingKey): Promise<InheritanceChoiceRecord | null>;
  listInheritanceChoices(foodId: FoodId): Promise<InheritanceChoiceRecord[]>;
  /** Inserts or replaces the choice for the food and setting. */
  putInheritanceChoice(row: InheritanceChoiceRecord): Promise<void>;
  /** Removes the choice; false if there was none. */
  deleteInheritanceChoice(foodId: FoodId, key: SettingKey): Promise<boolean>;

  getPersonSettings(personId: PersonId): Promise<PersonSettingsRecord | null>;
  /** Inserts or replaces the person's settings. */
  putPersonSettings(row: PersonSettingsRecord): Promise<void>;

  /** Saves an event with the change that caused it (ERD section 12). */
  insertEvent(row: EventRecord): Promise<void>;
  /** The events after `after` (all of them if null), oldest first, at most `limit`. */
  listEvents(after: EventId | null, limit: number): Promise<EventRecord[]>;
  /** Deletes the events that happened before `cutoff`; returns how many (retention, ERD section 12). */
  deleteEventsBefore(cutoff: Timestamp): Promise<number>;
}

export interface CatalogStorage {
  /**
   * Runs `work` as one transaction. If it throws, nothing it wrote is kept and the error is passed on.
   * Transactions don't see each other's half-done work.
   */
  transaction<Result>(work: (tx: CatalogTransaction) => Promise<Result>): Promise<Result>;
}
