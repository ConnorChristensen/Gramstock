// The household's stock settings: its caution, reminder time and the order printed dates are typed in (C4, C6, D14).
import { UpdateHouseholdSettingsInput } from "@gramstock/stock-contract/inputs";
import type { Stock } from "@gramstock/stock-contract/api";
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

/** C4: a household that never changed its settings has the defaults: typical caution, no reminder and printed dates typed day-month-year. */
function settingsView(row: HouseholdSettingsRecord | null) {
  return row === null
    ? { caution: "typical" as const, reminder_time: null, printed_date_order: "dmy" as const, updated_at: null }
    : { caution: row.caution, reminder_time: row.reminder_time, printed_date_order: row.printed_date_order, updated_at: row.updated_at };
}
