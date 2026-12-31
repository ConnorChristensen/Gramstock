// A person's own nutrition settings: on or off (A4), and kcal or kJ (L5).
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { UpdateSettingsInput } from "@gramstock/nutrition-contract/inputs";
import type { SettingsView } from "@gramstock/nutrition-contract/inputs";
import type { IdentityForNutrition } from "@gramstock/nutrition-contract/ports";
import { DEFAULT_CLOSE_PERCENT, DEFAULT_ON_TARGET_PERCENT } from "@gramstock/nutrition-contract/records";
import type { EnergyUnit, PersonSettingsRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { localDateOf } from "@gramstock/shared/dates";
import type { Timestamp } from "@gramstock/shared/dates";
import { personOf } from "@gramstock/shared/request-context";
import type { RequestContext } from "@gramstock/shared/request-context";
import { publish } from "./events.ts";
import { fillGuideline } from "./target-rows.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

/** Where packs print energy in kJ (decisions/nutrition.md); everywhere else the usual unit is kcal (L5). */
const KJ_COUNTRIES: ReadonlySet<string> = new Set(["AU", "NZ"]);

/** A4: refuses with `nutrition_off` unless the person asking has nutrition on. */
export async function requireTracking(storage: NutritionStorage, context: RequestContext): Promise<void> {
  const row = await storage.transaction((tx) => tx.getPersonSettings(personOf(context)));
  if (row?.tracking !== true) {
    fail({ code: "nutrition_off" });
  }
}

/** L5: the unit of someone who hasn't chosen one. */
export async function usualEnergyUnit(identity: IdentityForNutrition, context: RequestContext): Promise<EnergyUnit> {
  return KJ_COUNTRIES.has((await identity.getHousehold(context)).country) ? "kJ" : "kcal";
}

export interface SettingsDependencies {
  readonly storage: NutritionStorage;
  readonly identity: IdentityForNutrition;
  readonly now: () => Timestamp;
}

/** Not part of the module's API: the host calls it at every start, for people who had nutrition on before there was a guideline. */
export interface GuidelineFill {
  fillGuidelines(context: RequestContext): Promise<void>;
}

export function settingsOperations(deps: SettingsDependencies): Pick<Nutrition, "getSettings" | "updateSettings" | "listTracking"> & GuidelineFill {
  const { storage, identity, now } = deps;

  const usualUnit = (context: RequestContext) => usualEnergyUnit(identity, context);

  function viewOf(row: PersonSettingsRecord | null, usual: EnergyUnit): SettingsView {
    return {
      tracking: row?.tracking ?? false,
      energy_unit: row?.energy_unit ?? usual,
      energy_unit_is_default: (row?.energy_unit ?? null) === null,
      updated_at: row?.updated_at ?? null,
    };
  }

  const peopleOf = async (context: RequestContext) => (await identity.listPeople(context, {})).map((person) => person.id);

  return {
    async fillGuidelines(context) {
      requirePermission(context, "nutrition:write");
      const stamp = now();
      const today = localDateOf(stamp, context.time_zone);
      await storage.transaction(async (tx) => {
        for (const row of await tx.listPersonSettings()) {
          if (row.tracking && (await fillGuideline(tx, row.person_id, today, stamp))) {
            await publish(tx, stamp, { type: "nutrition.settings.changed", subject: row.person_id, data: {} });
          }
        }
      });
    },

    async getSettings(context) {
      requirePermission(context, "nutrition:read");
      const usual = await usualUnit(context);
      return viewOf(await storage.transaction((tx) => tx.getPersonSettings(personOf(context))), usual);
    },

    async updateSettings(context, raw) {
      requirePermission(context, "nutrition:write");
      const input = parseInput(UpdateSettingsInput, raw);
      if (!(await peopleOf(context)).includes(personOf(context))) {
        fail({ code: "person_not_found", person_id: personOf(context) });
      }
      const usual = await usualUnit(context);
      return storage.transaction(async (tx) => {
        const existing = await tx.getPersonSettings(personOf(context));
        const tracking = input.tracking ?? existing?.tracking ?? false;
        const energy_unit = input.energy_unit === undefined ? (existing?.energy_unit ?? null) : input.energy_unit;
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (tracking === (existing?.tracking ?? false) && energy_unit === (existing?.energy_unit ?? null)) {
          return viewOf(existing, usual);
        }
        if ((existing?.updated_at ?? null) !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: existing?.updated_at ?? null });
        }
        const stamp = now();
        const row: PersonSettingsRecord = {
          person_id: personOf(context),
          tracking,
          // Off and on again starts a new stretch.
          tracking_since: tracking ? (existing?.tracking_since ?? localDateOf(stamp, context.time_zone)) : null,
          energy_unit,
          on_target_percent: existing?.on_target_percent ?? DEFAULT_ON_TARGET_PERCENT,
          close_percent: existing?.close_percent ?? DEFAULT_CLOSE_PERCENT,
          created_at: existing?.created_at ?? stamp,
          updated_at: existing === null ? stamp : nextVersion(stamp, existing.updated_at),
        };
        await tx.putPersonSettings(row);
        // I2: turning nutrition on fills in the guideline's limits.
        if (tracking && existing?.tracking !== true) {
          await fillGuideline(tx, personOf(context), localDateOf(stamp, context.time_zone), stamp);
        }
        await publish(tx, stamp, { type: "nutrition.settings.changed", subject: personOf(context), data: {} });
        return viewOf(row, usual);
      });
    },

    async listTracking(context) {
      requirePermission(context, "nutrition:read");
      const people = new Set(await peopleOf(context));
      const rows = await storage.transaction((tx) => tx.listPersonSettings());
      return { person_ids: rows.filter((row) => row.tracking && people.has(row.person_id)).map((row) => row.person_id) };
    },
  };
}
