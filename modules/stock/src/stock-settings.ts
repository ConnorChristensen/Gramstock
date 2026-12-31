// The household's stock settings: its reminder time, the order printed dates are typed in and when expiring soon starts (C6, D14).
import { UpdateHouseholdSettingsInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
import { DEFAULT_EXPIRING_SOON_DAYS } from "@gramstock/stock-contract/records";
import type { HouseholdSettingsRecord } from "@gramstock/stock-contract/records";
import type { StockStorage } from "@gramstock/stock-contract/storage";
import type { Timestamp } from "@gramstock/shared/dates";
import { publish } from "./events.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface SettingsDeps {
  readonly storage: StockStorage;
  readonly now: () => Timestamp;
}

export type SettingsOperations = Pick<Stock, "householdSettings" | "updateHouseholdSettings">;

export function settingsOperations({ storage, now }: SettingsDeps): SettingsOperations {
  return {
    async householdSettings(context) {
      requirePermission(context, "stock:read");
      return storage.transaction(async (tx) => settingsView(await tx.getHouseholdSettings()));
    },

    async updateHouseholdSettings(context, raw) {
      requirePermission(context, "stock:write");
      if (context.role !== "owner") {
        fail({ code: "owner_only" });
      }
      const input = parseInput(UpdateHouseholdSettingsInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getHouseholdSettings();
        // The same settings again (a retry of an edit that went through) change nothing and need no version.
        if (existing?.reminder_time === input.reminder_time && existing.printed_date_order === input.printed_date_order && existing.expiring_soon_days === input.expiring_soon_days) {
          return settingsView(existing);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "settings_changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: HouseholdSettingsRecord = {
          reminder_time: input.reminder_time,
          printed_date_order: input.printed_date_order,
          expiring_soon_days: input.expiring_soon_days,
          leftovers_shelf_life_id: existing?.leftovers_shelf_life_id ?? null,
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

/** A household that never changed its settings has the defaults: no reminder and printed dates typed day-month-year. */
function settingsView(row: HouseholdSettingsRecord | null) {
  return row === null
    ? { reminder_time: null, printed_date_order: "dmy" as const, expiring_soon_days: DEFAULT_EXPIRING_SOON_DAYS, updated_at: null }
    : { reminder_time: row.reminder_time, printed_date_order: row.printed_date_order, expiring_soon_days: row.expiring_soon_days, updated_at: row.updated_at };
}
