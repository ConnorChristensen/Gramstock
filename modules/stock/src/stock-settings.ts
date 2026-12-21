// Stock's settings operations: the household's shelf-life settings per food (C1, C2, C5), what applies
// to a food after inheritance (B6, C8), and the household's caution and reminder time (C4, D14).
import {
  FoodIdInput,
  SetFoodShelfLifeInput,
  UpdateHouseholdSettingsInput,
} from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import type { FoodShelfLifeRecord, HouseholdSettingsRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { foodOf, treeOf } from "./catalog-access.ts";
import { publish } from "./events.ts";
import { resolveShelfLife, viewOfShelfLife } from "./shelf-life.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface SettingsDeps {
  readonly storage: StockStorage;
  readonly catalog: CatalogForStock;
  readonly now: () => Timestamp;
}

export type SettingsOperations = Pick<
  Stock,
  | "setFoodShelfLife"
  | "clearFoodShelfLife"
  | "getFoodShelfLife"
  | "effectiveShelfLife"
  | "householdSettings"
  | "updateHouseholdSettings"
>;

export function settingsOperations({ storage, catalog, now }: SettingsDeps): SettingsOperations {
  return {
    async setFoodShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(SetFoodShelfLifeInput, raw);
      const food = await foodOf(catalog, context, input.food_id);
      if (food.food.archived_at !== null) {
        fail({ code: "food_archived", food_id: input.food_id });
      }

      return storage.transaction(async (tx) => {
        const existing = await tx.getFoodShelfLife(input.food_id);
        const stamp = now();
        const wanted: FoodShelfLifeRecord = {
          food_id: input.food_id,
          date_type: input.date_type,
          sealed_days: input.sealed_days,
          opened_days: input.opened_days,
          frozen_days: input.frozen_days,
          thawed_days: input.thawed_days,
          usually_frozen: input.usually_frozen,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        // The same settings again (a retry of an edit that went through) change nothing and need no version.
        if (existing !== null && sameSettings(existing, wanted)) {
          return existing;
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "shelf_life_changed_since_read", food_id: input.food_id, current_updated_at: existing?.updated_at ?? null });
        }
        await tx.putFoodShelfLife(wanted);
        await publish(tx, stamp, { type: "stock.shelf_life.changed", subject: input.food_id, data: {} });
        return wanted;
      });
    },

    async clearFoodShelfLife(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(FoodIdInput, raw);
      await storage.transaction(async (tx) => {
        if (await tx.deleteFoodShelfLife(input.food_id)) {
          await publish(tx, now(), { type: "stock.shelf_life.changed", subject: input.food_id, data: {} });
        }
      });
    },

    async getFoodShelfLife(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(FoodIdInput, raw);
      await foodOf(catalog, context, input.food_id);
      return storage.transaction((tx) => tx.getFoodShelfLife(input.food_id));
    },

    async effectiveShelfLife(context, raw) {
      requirePermission(context, "stock:read");
      const input = parseInput(FoodIdInput, raw);
      await foodOf(catalog, context, input.food_id);
      const tree = await treeOf(catalog, context, input.food_id);
      return storage.transaction(async (tx) => viewOfShelfLife(input.food_id, await resolveShelfLife(tx, tree)));
    },

    async householdSettings(context) {
      requirePermission(context, "stock:read");
      return storage.transaction(async (tx) => settingsView(await tx.getHouseholdSettings()));
    },

    async updateHouseholdSettings(context, raw) {
      requirePermission(context, "stock:write");
      const input = parseInput(UpdateHouseholdSettingsInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getHouseholdSettings();
        // The same settings again (a retry of an edit that went through) change nothing and need no version.
        if (existing?.caution === input.caution && existing.reminder_time === input.reminder_time && existing.printed_date_order === input.printed_date_order) {
          return settingsView(existing);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "settings_changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: HouseholdSettingsRecord = {
          caution: input.caution,
          reminder_time: input.reminder_time,
          printed_date_order: input.printed_date_order,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putHouseholdSettings(row);
        await publish(tx, stamp, { type: "stock.settings.changed", subject: "settings", data: {} });
        return settingsView(row);
      });
    },
  };
}

function sameSettings(a: FoodShelfLifeRecord, b: FoodShelfLifeRecord): boolean {
  return (
    a.date_type === b.date_type &&
    a.sealed_days === b.sealed_days &&
    a.opened_days === b.opened_days &&
    a.frozen_days === b.frozen_days &&
    a.thawed_days === b.thawed_days &&
    a.usually_frozen === b.usually_frozen
  );
}

/** C4: a household that never changed its settings has the defaults: typical caution, no reminder and printed dates typed day-month-year. */
function settingsView(row: HouseholdSettingsRecord | null) {
  return row === null
    ? { caution: "typical" as const, reminder_time: null, printed_date_order: "dmy" as const, updated_at: null }
    : { caution: row.caution, reminder_time: row.reminder_time, printed_date_order: row.printed_date_order, updated_at: row.updated_at };
}
