// Each person's own targets and how close counts (I1). A change to a target applies from the household's today, so a
// past day keeps what it had; the percentages have no date. Both are saved in one transaction, against the version of
// the person's settings.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetTargetsInput, SetTargetsInput } from "@gramstock/nutrition-contract/inputs";
import type { Target, TargetsView } from "@gramstock/nutrition-contract/inputs";
import { perDay, TARGET_NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { IdentityForNutrition } from "@gramstock/nutrition-contract/ports";
import { DEFAULT_CLOSE_PERCENT, DEFAULT_ON_TARGET_PERCENT } from "@gramstock/nutrition-contract/records";
import type { PersonSettingsRecord, TargetRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { toNumber } from "@gramstock/shared/amounts/shared";
import { localDateOf } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, TargetId } from "@gramstock/shared/ids";
import type { PersonId } from "@gramstock/shared/ids";
import { publish } from "./events.ts";
import { requireTracking } from "./settings.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";

export interface TargetDependencies {
  readonly storage: NutritionStorage;
  readonly identity: IdentityForNutrition;
  readonly now: () => Timestamp;
}

/** The targets in force on a day: of each nutrient and kind the row with the latest first day on or before it. */
export function targetsOn(rows: readonly TargetRecord[], date: LocalDate): Target[] {
  return TARGET_NUTRIENTS.flatMap((code) => {
    // Rows come ordered by their first day within a nutrient.
    const row = rows.findLast((each) => each.nutrient_code === code && each.kind === "target" && each.valid_from <= date);
    return row === undefined || row.amount === null ? [] : [{ code, kind: row.kind, amount: toNumber(row.amount) }];
  });
}

function viewOf(person_id: PersonId, on: LocalDate, rows: readonly TargetRecord[], settings: PersonSettingsRecord | null): TargetsView {
  return {
    person_id,
    on,
    targets: targetsOn(rows, on),
    on_target_percent: settings?.on_target_percent ?? DEFAULT_ON_TARGET_PERCENT,
    close_percent: settings?.close_percent ?? DEFAULT_CLOSE_PERCENT,
    updated_at: settings?.updated_at ?? null,
  };
}

export function targetOperations(deps: TargetDependencies): Pick<Nutrition, "getTargets" | "setTargets"> {
  const { storage, identity, now } = deps;
  return {
    async getTargets(context, raw) {
      requirePermission(context, "nutrition:read");
      const input = parseInput(GetTargetsInput, raw);
      await requireTracking(storage, context);
      const inHousehold = (await identity.listPeople(context, {})).some((person) => person.id === input.person_id);
      const on = input.on ?? localDateOf(now(), context.time_zone);
      return storage.transaction(async (tx) => {
        const settings = await tx.getPersonSettings(input.person_id);
        // A4: someone with nutrition off shows nothing of theirs.
        if (!inHousehold || settings?.tracking !== true) {
          fail({ code: "person_not_found", person_id: input.person_id });
        }
        return viewOf(input.person_id, on, await tx.listTargets(input.person_id), settings);
      });
    },

    async setTargets(context, raw) {
      requirePermission(context, "nutrition:write");
      const input = parseInput(SetTargetsInput, raw);
      await requireTracking(storage, context);
      // Refused before anything is written if it has more than 3 decimals.
      const wanted = new Map(
        input.targets.map((target, index) => {
          if (Number(target.amount.toFixed(3)) !== target.amount) {
            fail({ code: "invalid_input", field: `targets.${String(index)}.amount`, reason: "too_many_decimals" });
          }
          return [target.code, perDay.of(target.amount)] as const;
        }),
      );
      return storage.transaction(async (tx) => {
        const settings = (await tx.getPersonSettings(context.person)) ?? fail({ code: "nutrition_off" });
        const rows = await tx.listTargets(context.person);
        const stamp = now();
        const today = localDateOf(stamp, context.time_zone);
        const inForce = new Map(targetsOn(rows, today).map((target) => [target.code, perDay.of(target.amount)]));
        const changed = TARGET_NUTRIENTS.filter((code) => inForce.get(code) !== wanted.get(code));
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (changed.length === 0 && settings.on_target_percent === input.on_target_percent && settings.close_percent === input.close_percent) {
          return viewOf(context.person, today, rows, settings);
        }
        if (settings.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: settings.updated_at });
        }
        for (const code of changed) {
          // A second change on the same day replaces the first.
          const same = rows.find((row) => row.nutrient_code === code && row.kind === "target" && row.valid_from === today);
          await tx.putTarget({
            id: same?.id ?? newId(TargetId),
            person_id: context.person,
            nutrient_code: code,
            kind: "target",
            amount: wanted.get(code) ?? null,
            valid_from: today,
            created_at: same?.created_at ?? stamp,
            updated_at: same === undefined ? stamp : nextVersion(stamp, same.updated_at),
          });
        }
        const next = { ...settings, on_target_percent: input.on_target_percent, close_percent: input.close_percent, updated_at: nextVersion(stamp, settings.updated_at) };
        await tx.putPersonSettings(next);
        await publish(tx, stamp, { type: "nutrition.settings.changed", subject: context.person, data: {} });
        return viewOf(context.person, today, await tx.listTargets(context.person), next);
      });
    },
  };
}
