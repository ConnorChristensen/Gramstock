// The shopping module's rules (docs/features/g-shopping): one shared list of plain entries. Ticking is an action, so
// two people ticking the same entry both succeed; editing is checked against what was read (ERD rule 6.12). It needs
// only the catalog; where stock is installed, a food that is never stocked is kept off the list (B9a).
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import type { FoodId, ShoppingEntryId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { Shopping } from "@gramstock/shopping-contract/api";
import type { CatalogForShopping } from "@gramstock/shopping-contract/catalog-port";
import { AddEntryInput, ClearTickedInput, EntryIdInput, UpdateEntryInput } from "@gramstock/shopping-contract/inputs";
import type { EntryRecord } from "@gramstock/shopping-contract/records";
import type { StockForShopping } from "@gramstock/shopping-contract/stock-port";
import type { ShoppingStorage, ShoppingTransaction } from "@gramstock/shopping-contract/storage";
import { eventOf, publish } from "./events.ts";
import { amountIn, fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface ShoppingOptions {
  readonly storage: ShoppingStorage;
  /** The catalog, by its contract: the real module in one process, a client for it otherwise. */
  readonly catalog: CatalogForShopping;
  /** Null where stock is not installed. */
  readonly stock: StockForShopping | null;
  /** The time, as a timestamp. Tests set it. */
  readonly now?: () => Timestamp;
}

/** The shopping module, plus what only the host calls. */
export interface ShoppingModule extends Shopping {
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

async function entryOf(tx: ShoppingTransaction, id: ShoppingEntryId): Promise<EntryRecord> {
  return (await tx.getEntry(id)) ?? fail({ code: "entry_not_found", entry_id: id });
}

export function createShopping(options: ShoppingOptions): ShoppingModule {
  const { storage, catalog, stock } = options;
  const now = options.now ?? systemNow;

  async function foodOf(context: RequestContext, id: FoodId): Promise<FoodView> {
    try {
      return await catalog.getFood(context, { id });
    } catch (error) {
      if (error instanceof CatalogFailure && error.error.code === "food_not_found") {
        return fail({ code: "food_not_found", food_id: id });
      }
      throw error;
    }
  }

  /** Writes a changed row, with its new version, and says so. */
  async function save(tx: ShoppingTransaction, existing: EntryRecord, changes: Partial<EntryRecord>): Promise<EntryRecord> {
    const stamp = now();
    const row = { ...existing, ...changes, updated_at: nextVersion(stamp, existing.updated_at) };
    await tx.updateEntry(row);
    await publish(tx, stamp, { type: "shopping.entry.changed", subject: row.id, data: {} });
    return row;
  }

  async function remove(tx: ShoppingTransaction, id: ShoppingEntryId): Promise<void> {
    if (await tx.deleteEntry(id)) {
      await publish(tx, now(), { type: "shopping.entry.changed", subject: id, data: {} });
    }
  }

  return {
    async listEntries(context) {
      requirePermission(context, "shopping:read");
      return storage.transaction(async (tx) => (await tx.listEntries()).filter((row) => row.put_away_at === null));
    },

    async addEntry(context, raw) {
      requirePermission(context, "shopping:write");
      const input = parseInput(AddEntryInput, raw);
      if ((input.food_id === null) === (input.free_text === null)) {
        fail({ code: "invalid_input", field: "free_text", reason: "food_or_text" });
      }
      if (input.food_id === null && input.amount !== null) {
        fail({ code: "invalid_input", field: "amount", reason: "not_for_free_text" });
      }
      // Read before the storage is opened, so two storages are never open at once.
      const view = input.food_id === null ? null : await foodOf(context, input.food_id);
      const amount = view === null || input.amount === null ? null : amountIn(view.food.measure, input.amount);
      const repeatOf = (row: EntryRecord): EntryRecord =>
        row.food_id === input.food_id && row.free_text === input.free_text && row.amount === amount ? row : fail({ code: "id_in_use", entry_id: input.id });
      // A repeat is answered as before, whatever has happened to its food since.
      const existing = await storage.transaction((tx) => tx.getEntry(input.id));
      if (existing !== null) {
        return repeatOf(existing);
      }
      if (view !== null) {
        const food_id = view.food.id;
        if (view.food.archived_at !== null) {
          fail({ code: "food_archived", food_id });
        }
        if (stock !== null && (await stock.available(context, { food_id })).status === "not_stocked") {
          fail({ code: "food_not_stocked", food_id });
        }
      }
      return storage.transaction(async (tx) => {
        const raced = await tx.getEntry(input.id);
        if (raced !== null) {
          return repeatOf(raced);
        }
        const stamp = now();
        const row: EntryRecord = {
          id: input.id,
          food_id: input.food_id,
          free_text: input.free_text,
          amount,
          packages: null,
          origin: "manual",
          added_by: context.person,
          checked_at: null,
          checked_by: null,
          put_away_at: null,
          created_at: stamp,
          updated_at: stamp,
        };
        await tx.insertEntry(row);
        await publish(tx, stamp, { type: "shopping.entry.changed", subject: row.id, data: {} });
        return row;
      });
    },

    async updateEntry(context, raw) {
      requirePermission(context, "shopping:write");
      const input = parseInput(UpdateEntryInput, raw);
      const { food_id } = await storage.transaction((tx) => entryOf(tx, input.id));
      if (food_id === null && (input.free_text === null || input.amount !== null)) {
        fail({ code: "invalid_input", field: input.amount === null ? "free_text" : "amount", reason: input.amount === null ? "too_small" : "not_for_free_text" });
      }
      if (food_id !== null && input.free_text !== null) {
        fail({ code: "invalid_input", field: "free_text", reason: "not_for_a_food" });
      }
      const measure = food_id === null || input.amount === null ? null : (await foodOf(context, food_id)).food.measure;
      const amount = measure === null || input.amount === null ? null : amountIn(measure, input.amount);
      return storage.transaction(async (tx) => {
        const existing = await entryOf(tx, input.id);
        // The same again (a retry of an edit that went through) changes nothing and needs no version.
        if (existing.amount === amount && existing.free_text === input.free_text) {
          return existing;
        }
        if (existing.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", entry_id: input.id, current_updated_at: existing.updated_at });
        }
        // How many packages the old amount was no longer holds.
        return save(tx, existing, { amount, free_text: input.free_text, packages: null });
      });
    },

    async tickEntry(context, raw) {
      requirePermission(context, "shopping:write");
      const input = parseInput(EntryIdInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await entryOf(tx, input.id);
        return existing.checked_at === null ? save(tx, existing, { checked_at: now(), checked_by: context.person }) : existing;
      });
    },

    async untickEntry(context, raw) {
      requirePermission(context, "shopping:write");
      const input = parseInput(EntryIdInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await entryOf(tx, input.id);
        return existing.checked_at === null ? existing : save(tx, existing, { checked_at: null, checked_by: null });
      });
    },

    async removeEntry(context, raw) {
      requirePermission(context, "shopping:write");
      const input = parseInput(EntryIdInput, raw);
      await storage.transaction((tx) => remove(tx, input.id));
    },

    async clearTicked(context, raw) {
      requirePermission(context, "shopping:write");
      const input = parseInput(ClearTickedInput, raw);
      await storage.transaction(async (tx) => {
        for (const id of input.ids) {
          const row = await tx.getEntry(id);
          if (row !== null && row.checked_at !== null && row.put_away_at === null) {
            await remove(tx, id);
          }
        }
      });
    },

    async listEvents(context, raw) {
      requirePermission(context, "shopping:read");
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
