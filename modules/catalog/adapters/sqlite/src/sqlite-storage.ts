// The catalog's storage port on SQLite, through Drizzle. The adapter never opens a database: the host
// gives it a Drizzle database (`drizzle-orm/bun-sqlite` on Bun, `drizzle-orm/better-sqlite3` on Node.js),
// already migrated with the migrations in `drizzle/` and with foreign keys switched on, so the same code
// runs wherever Drizzle's synchronous SQLite drivers do.
// Transactions: `BEGIN` and `COMMIT` around the module's work, one at a time through the `Serializer`
// (the work awaits between statements, so without it two transactions on one connection would interleave).
// Every row read is parsed with the contract's schema, so what comes out of the database is checked like
// any other input (ERD section 11).
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import {
  BarcodeRecord, ExternalRefRecord,
  FoodRecord,
  InheritanceChoiceRecord,
  MembershipRecord,
  PersonSettingsRecord,
  ProductRecord,
} from "@gramstock/catalog-contract/records";
import { StorageConflict, StorageNotFound } from "@gramstock/catalog-contract/storage";
import type { CatalogStorage, CatalogTransaction } from "@gramstock/catalog-contract/storage";
import { EventData, EventRecord } from "@gramstock/shared/events";
import { createSerializer } from "@gramstock/shared/serializer";
import type { Serializer } from "@gramstock/shared/serializer";
import { catalogBarcode, catalogEvent, catalogExternalRef, catalogFood, catalogInheritanceChoice, catalogMembership, catalogPersonSettings, catalogProduct } from "./schema.ts";

/** A Drizzle SQLite database with a synchronous driver (`bun:sqlite`, better-sqlite3). */
export type SqliteDatabase = SQLiteAsyncDatabase<"sync", unknown>;

export interface SqliteStorageOptions {
  /**
   * Makes transactions wait for each other. Give every adapter that shares this connection the same one;
   * without it, the adapter queues only its own, which is right only when it is the connection's one user.
   */
  readonly serialize?: Serializer;
}

const ForeignKeysPragma = z.array(z.object({ foreign_keys: z.number() }));

/** Runs a synchronous database call so that a failure arrives as a rejection, as the port promises. */
function run<Result>(work: () => Result): Promise<Result> {
  return Promise.resolve().then(work);
}

function first<Row>(rows: readonly Row[]): Row | null {
  return rows[0] ?? null;
}

export function createSqliteStorage(db: SqliteDatabase, options: SqliteStorageOptions = {}): CatalogStorage {
  const [pragma] = ForeignKeysPragma.parse(db.all(sql`PRAGMA foreign_keys`));
  if (pragma?.foreign_keys !== 1) {
    throw new Error("the catalog's SQLite storage needs foreign keys switched on: run `PRAGMA foreign_keys = ON` when opening the database");
  }
  const serialize = options.serialize ?? createSerializer();

  const tx: CatalogTransaction = {
    getFood: (id) =>
      run(() => {
        const row = first(db.select().from(catalogFood).where(eq(catalogFood.id, id)).all());
        return row === null ? null : FoodRecord.parse(row);
      }),
    listFoods: () => run(() => db.select().from(catalogFood).all().map((row) => FoodRecord.parse(row))),
    insertFood: (row) =>
      run(() => {
        const made = db.insert(catalogFood).values(row).onConflictDoNothing().returning({ id: catalogFood.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("catalog_food");
        }
      }),
    updateFood: (row) =>
      run(() => {
        const { id, ...changes } = row;
        const made = db.update(catalogFood).set(changes).where(eq(catalogFood.id, id)).returning({ id: catalogFood.id }).all();
        if (made.length === 0) {
          throw new StorageNotFound("catalog_food");
        }
      }),

    getProduct: (foodId) =>
      run(() => {
        const row = first(db.select().from(catalogProduct).where(and(eq(catalogProduct.food_id, foodId))).all());
        return row === null ? null : ProductRecord.parse(row);
      }),
    insertProduct: (row) =>
      run(() => {
        const made = db.insert(catalogProduct).values(row).onConflictDoNothing().returning({ id: catalogProduct.food_id }).all();
        if (made.length === 0) {
          throw new StorageConflict("catalog_product");
        }
      }),
    updateProduct: (row) =>
      run(() => {
        const { food_id: foodId, ...changes } = row;
        const made = db
          .update(catalogProduct)
          .set(changes)
          .where(and(eq(catalogProduct.food_id, foodId)))
          .returning({ id: catalogProduct.food_id })
          .all();
        if (made.length === 0) {
          throw new StorageNotFound("catalog_product");
        }
      }),

    listParents: (memberId) =>
      run(() =>
        db
          .select()
          .from(catalogMembership)
          .where(and(eq(catalogMembership.member_id, memberId)))
          .all()
          .map((row) => MembershipRecord.parse(row)),
      ),
    listMembers: (categoryId) =>
      run(() =>
        db
          .select()
          .from(catalogMembership)
          .where(and(eq(catalogMembership.category_id, categoryId)))
          .all()
          .map((row) => MembershipRecord.parse(row)),
      ),
    listMemberships: () => run(() => db.select().from(catalogMembership).all().map((row) => MembershipRecord.parse(row))),
    insertMembership: (row) =>
      run(() => {
        const made = db.insert(catalogMembership).values(row).onConflictDoNothing().returning({ id: catalogMembership.member_id }).all();
        if (made.length === 0) {
          throw new StorageConflict("catalog_membership");
        }
      }),
    deleteMembership: (categoryId, memberId) =>
      run(
        () =>
          db
            .delete(catalogMembership)
            .where(and(eq(catalogMembership.category_id, categoryId), eq(catalogMembership.member_id, memberId)))
            .returning({ id: catalogMembership.member_id })
            .all().length > 0,
      ),

    getBarcode: (barcode) =>
      run(() => {
        const row = first(db.select().from(catalogBarcode).where(and(eq(catalogBarcode.barcode, barcode))).all());
        return row === null ? null : BarcodeRecord.parse(row);
      }),
    listBarcodes: (productId) =>
      run(() =>
        db
          .select()
          .from(catalogBarcode)
          .where(and(eq(catalogBarcode.product_id, productId)))
          .all()
          .map((row) => BarcodeRecord.parse(row)),
      ),
    insertBarcode: (row) =>
      run(() => {
        const made = db.insert(catalogBarcode).values(row).onConflictDoNothing().returning({ id: catalogBarcode.barcode }).all();
        if (made.length === 0) {
          throw new StorageConflict("catalog_barcode");
        }
      }),
    updateBarcode: (row) =>
      run(() => {
        const { barcode, ...changes } = row;
        const made = db
          .update(catalogBarcode)
          .set(changes)
          .where(and(eq(catalogBarcode.barcode, barcode)))
          .returning({ id: catalogBarcode.barcode })
          .all();
        if (made.length === 0) {
          throw new StorageNotFound("catalog_barcode");
        }
      }),
    deleteBarcode: (barcode) =>
      run(
        () =>
          db
            .delete(catalogBarcode)
            .where(and(eq(catalogBarcode.barcode, barcode)))
            .returning({ id: catalogBarcode.barcode })
            .all().length > 0,
      ),

    listExternalRefs: (foodId) =>
      run(() =>
        db
          .select()
          .from(catalogExternalRef)
          .where(and(eq(catalogExternalRef.food_id, foodId)))
          .orderBy(catalogExternalRef.source, catalogExternalRef.external_id)
          .all()
          .map((row) => ExternalRefRecord.parse(row)),
      ),
    insertExternalRef: (row) =>
      run(() => {
        const made = db.insert(catalogExternalRef).values(row).onConflictDoNothing().returning({ id: catalogExternalRef.id }).all();
        if (made.length === 0) {
          throw new StorageConflict("catalog_external_ref");
        }
      }),
    updateExternalRef: (row) =>
      run(() => {
        const { food_id: foodId, source, external_id: externalId, ...changes } = row;
        const made = db
          .update(catalogExternalRef)
          .set(changes)
          .where(and(eq(catalogExternalRef.food_id, foodId), eq(catalogExternalRef.source, source), eq(catalogExternalRef.external_id, externalId)))
          .returning({ id: catalogExternalRef.id })
          .all();
        if (made.length === 0) {
          throw new StorageNotFound("catalog_external_ref");
        }
      }),

    getInheritanceChoice: (foodId, key) =>
      run(() => {
        const row = first(
          db
            .select()
            .from(catalogInheritanceChoice)
            .where(and(eq(catalogInheritanceChoice.food_id, foodId), eq(catalogInheritanceChoice.setting_key, key)))
            .all(),
        );
        return row === null ? null : InheritanceChoiceRecord.parse(row);
      }),
    listInheritanceChoices: (foodId) =>
      run(() =>
        db
          .select()
          .from(catalogInheritanceChoice)
          .where(and(eq(catalogInheritanceChoice.food_id, foodId)))
          .all()
          .map((row) => InheritanceChoiceRecord.parse(row)),
      ),
    putInheritanceChoice: (row) =>
      run(() => {
        db.insert(catalogInheritanceChoice)
          .values(row)
          .onConflictDoUpdate({
            target: [catalogInheritanceChoice.food_id, catalogInheritanceChoice.setting_key],
            set: { winning_category_id: row.winning_category_id, created_at: row.created_at, updated_at: row.updated_at },
          })
          .run();
      }),
    deleteInheritanceChoice: (foodId, key) =>
      run(
        () =>
          db
            .delete(catalogInheritanceChoice)
            .where(and(eq(catalogInheritanceChoice.food_id, foodId), eq(catalogInheritanceChoice.setting_key, key)))
            .returning({ id: catalogInheritanceChoice.food_id })
            .all().length > 0,
      ),

    getPersonSettings: (personId) =>
      run(() => {
        const row = db.select().from(catalogPersonSettings).where(eq(catalogPersonSettings.person_id, personId)).get();
        return row === undefined ? null : PersonSettingsRecord.parse(row);
      }),
    putPersonSettings: (row) =>
      run(() => {
        db.insert(catalogPersonSettings)
          .values(row)
          .onConflictDoUpdate({ target: catalogPersonSettings.person_id, set: { product_name_format: row.product_name_format, created_at: row.created_at, updated_at: row.updated_at } })
          .run();
      }),

    insertEvent: (row) =>
      run(() => {
        const made = db
          .insert(catalogEvent)
          .values({ ...row, data: JSON.stringify(row.data) })
          .onConflictDoNothing()
          .returning({ id: catalogEvent.id })
          .all();
        if (made.length === 0) {
          throw new StorageConflict("catalog_event");
        }
      }),
    listEvents: (after, limit) =>
      run(() =>
        db
          .select()
          .from(catalogEvent)
          .where(after === null ? undefined : gt(catalogEvent.id, after))
          .orderBy(asc(catalogEvent.id))
          .limit(limit)
          .all()
          .map((row) => EventRecord.parse({ ...row, data: EventData.parse(JSON.parse(row.data)) })),
      ),
    deleteEventsBefore: (cutoff) =>
      run(() => {
        // Timestamps are fixed-width UTC text, so comparing them as text compares them as times.
        const deleted = db.delete(catalogEvent).where(lt(catalogEvent.occurred_at, cutoff)).returning({ id: catalogEvent.id }).all();
        return deleted.length;
      }),
  };

  return {
    transaction<Result>(work: (inside: CatalogTransaction) => Promise<Result>): Promise<Result> {
      return serialize(async () => {
        db.run(sql`BEGIN`);
        try {
          const result = await work(tx);
          db.run(sql`COMMIT`);
          return result;
        } catch (error) {
          db.run(sql`ROLLBACK`);
          throw error;
        }
      });
    },
  };
}
