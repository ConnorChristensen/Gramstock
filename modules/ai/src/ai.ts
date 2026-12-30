// The ai module (docs/features/k-ai-helpers): whether the household has AI helpers on, and who answers. AI reads and
// suggests, and never writes to another module. No helper is built yet.
import type { Ai } from "@gramstock/ai-contract/api";
import { UpdateSettingsInput } from "@gramstock/ai-contract/inputs";
import type { SettingsView } from "@gramstock/ai-contract/inputs";
import type { AiProvider } from "@gramstock/ai-contract/provider";
import type { SettingsRecord } from "@gramstock/ai-contract/records";
import type { AiStorage } from "@gramstock/ai-contract/storage";
import { timestampFromMillis, timestampToMillis } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { EVENT_RETENTION_DAYS, ListEventsInput } from "@gramstock/shared/events";
import { eventOf, publish } from "./events.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface AiOptions {
  readonly storage: AiStorage;
  /** Null when the host has none set up. */
  readonly provider: AiProvider | null;
  readonly now?: () => Timestamp;
}

export interface AiModule extends Ai {
  /** Deletes the events older than 30 days; returns how many. */
  pruneEvents(): Promise<number>;
}

function systemNow(): Timestamp {
  return timestampFromMillis(Date.now());
}

export function createAi(options: AiOptions): AiModule {
  const { storage, provider } = options;
  const now = options.now ?? systemNow;

  const viewOf = (row: SettingsRecord | null): SettingsView => ({
    enabled: row?.enabled ?? false,
    provider: provider === null ? null : { name: provider.name, model: provider.model },
    updated_at: row?.updated_at ?? null,
  });

  return {
    async getSettings(context) {
      requirePermission(context, "ai:read");
      return viewOf(await storage.transaction((tx) => tx.getSettings()));
    },

    async updateSettings(context, raw) {
      requirePermission(context, "ai:write");
      if (context.role !== "owner") {
        return fail({ code: "owner_only" });
      }
      const input = parseInput(UpdateSettingsInput, raw);
      return storage.transaction(async (tx) => {
        const existing = await tx.getSettings();
        // A repeat changes nothing and publishes nothing.
        if ((existing?.enabled ?? false) === input.enabled) {
          return viewOf(existing);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          return fail({ code: "changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: SettingsRecord = { enabled: input.enabled, created_at: existing?.created_at ?? stamp, updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at) };
        await (existing === null ? tx.insertSettings(row) : tx.updateSettings(row));
        await publish(tx, stamp, { type: "ai.settings.changed", subject: "settings", data: {} });
        return viewOf(row);
      });
    },

    async listEvents(context, raw) {
      requirePermission(context, "ai:read");
      const input = parseInput(ListEventsInput, raw);
      return storage.transaction(async (tx) => (await tx.listEvents(input.after, input.limit)).map(eventOf));
    },

    async pruneEvents() {
      const cutoff = timestampFromMillis(timestampToMillis(now()) - EVENT_RETENTION_DAYS * 86_400_000);
      return storage.transaction((tx) => tx.deleteEventsBefore(cutoff));
    },
  };
}
