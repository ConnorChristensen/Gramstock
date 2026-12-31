// Each person's own targets, limits and minima, and how close counts (I1, I2). A change to a target applies from the household's today, so a
// past day keeps what it had; the percentages have no date. Both are saved in one transaction, against the version of
// the person's settings.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetTargetsInput, SetTargetsInput } from "@gramstock/nutrition-contract/inputs";
import type { Limit, TargetsView } from "@gramstock/nutrition-contract/inputs";
import { LimitCode, LIMITS } from "@gramstock/nutrition-contract/limits";
import { perDay, TARGET_NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { IdentityForNutrition } from "@gramstock/nutrition-contract/ports";
import { DEFAULT_CLOSE_PERCENT, DEFAULT_ON_TARGET_PERCENT } from "@gramstock/nutrition-contract/records";
import type { PersonSettingsRecord, TargetRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import type { PerDay } from "@gramstock/nutrition-contract/nutrients";
import { localDateOf } from "@gramstock/shared/dates";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, TargetId } from "@gramstock/shared/ids";
import type { PersonId } from "@gramstock/shared/ids";
import { GUIDELINE } from "./data/guideline.ts";
import { publish } from "./events.ts";
import { requireTracking } from "./settings.ts";
import { fail, nextVersion, parseInput, requirePermission } from "./support.ts";
import { inForce, limitRow, limitsOn, subjectOf, targetsOn } from "./target-rows.ts";
import { personOf } from "@gramstock/shared/request-context";

export interface TargetDependencies {
  readonly storage: NutritionStorage;
  readonly identity: IdentityForNutrition;
  readonly now: () => Timestamp;
}

const GUIDELINE_LIMITS: readonly Limit[] = GUIDELINE.rules.map((rule) => ({ code: rule.limit, amount: rule.amount }));

function viewOf(person_id: PersonId, on: LocalDate, rows: readonly TargetRecord[], settings: PersonSettingsRecord | null): TargetsView {
  return {
    person_id,
    on,
    targets: targetsOn(rows, on),
    limits: limitsOn(rows, on),
    guideline: [...GUIDELINE_LIMITS],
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
      const amountOf = (field: string, amount: number): PerDay => {
        if (Number(amount.toFixed(3)) !== amount) {
          fail({ code: "invalid_input", field, reason: "too_many_decimals" });
        }
        return perDay.of(amount);
      };
      const wanted = new Map(input.targets.map((target, index) => [target.code, amountOf(`targets.${String(index)}.amount`, target.amount)] as const));
      const wantedLimits = input.limits === undefined ? null : new Map(input.limits.map((limit, index) => [limit.code, amountOf(`limits.${String(index)}.amount`, limit.amount)] as const));
      return storage.transaction(async (tx) => {
        const settings = (await tx.getPersonSettings(personOf(context))) ?? fail({ code: "nutrition_off" });
        const rows = await tx.listTargets(personOf(context));
        const stamp = now();
        const today = localDateOf(stamp, context.time_zone);
        const before = new Map(targetsOn(rows, today).map((target) => [target.code, perDay.of(target.amount)]));
        const changed = TARGET_NUTRIENTS.filter((code) => before.get(code) !== wanted.get(code));
        const limitsBefore = new Map(limitsOn(rows, today).map((limit) => [limit.code, perDay.of(limit.amount)]));
        const changedLimits = wantedLimits === null ? [] : LimitCode.options.filter((code) => limitsBefore.get(code) !== wantedLimits.get(code));
        // The same again (a retry of a save that went through) changes nothing and needs no version.
        if (changed.length === 0 && changedLimits.length === 0 && settings.on_target_percent === input.on_target_percent && settings.close_percent === input.close_percent) {
          return viewOf(personOf(context), today, rows, settings);
        }
        if (settings.updated_at !== input.expected_updated_at) {
          fail({ code: "changed_since_read", current_updated_at: settings.updated_at });
        }
        for (const code of changed) {
          // A second change on the same day replaces the first.
          const same = rows.find((row) => row.nutrient_code === code && row.kind === "target" && row.valid_from === today);
          await tx.putTarget({
            id: same?.id ?? newId(TargetId),
            person_id: personOf(context),
            nutrient_code: code,
            food_group_code: null,
            kind: "target",
            amount: wanted.get(code) ?? null,
            unit: "absolute",
            origin: "manual",
            valid_from: today,
            created_at: same?.created_at ?? stamp,
            updated_at: same === undefined ? stamp : nextVersion(stamp, same.updated_at),
          });
        }
        for (const code of changedLimits) {
          const same = inForce(rows, subjectOf(code), LIMITS[code].kind, today);
          await tx.putTarget(limitRow(personOf(context), code, wantedLimits?.get(code) ?? null, "manual", today, stamp, same?.valid_from === today ? same : undefined));
        }
        const next = { ...settings, on_target_percent: input.on_target_percent, close_percent: input.close_percent, updated_at: nextVersion(stamp, settings.updated_at) };
        await tx.putPersonSettings(next);
        await publish(tx, stamp, { type: "nutrition.settings.changed", subject: personOf(context), data: {} });
        return viewOf(personOf(context), today, await tx.listTargets(personOf(context)), next);
      });
    },
  };
}
