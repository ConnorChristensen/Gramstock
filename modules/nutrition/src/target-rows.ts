// The rows of a person's targets, minima and limits: which one is in force on a day, and how the guideline's are filled
// in (I1, I2). Apart from the operations, as turning nutrition on fills them too.
import type { Limit, Target } from "@gramstock/nutrition-contract/inputs";
import { LimitCode, LIMITS } from "@gramstock/nutrition-contract/limits";
import { perDay, TARGET_NUTRIENTS } from "@gramstock/nutrition-contract/nutrients";
import type { PerDay } from "@gramstock/nutrition-contract/nutrients";
import type { TargetKind, TargetOrigin, TargetRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionTransaction } from "@gramstock/nutrition-contract/storage";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { LocalDate, Timestamp } from "@gramstock/shared/dates";
import { newId, TargetId } from "@gramstock/shared/ids";
import type { PersonId } from "@gramstock/shared/ids";
import { GUIDELINE } from "./data/guideline.ts";
import { nextVersion } from "./support.ts";

/** The row in force on a day: of the rows about one thing, the one with the latest first day on or before it. */
export function inForce(rows: readonly TargetRecord[], subject: string, kind: TargetKind, date: LocalDate): TargetRecord | undefined {
  // Rows come ordered by their first day within a nutrient or group and kind.
  return rows.findLast((row) => (row.nutrient_code ?? row.food_group_code) === subject && row.kind === kind && row.valid_from <= date);
}

export const subjectOf = (code: LimitCode): string => {
  const { subject } = LIMITS[code];
  return "nutrient" in subject ? subject.nutrient : subject.food_group;
};

/** The targets to aim for on a day. */
export function targetsOn(rows: readonly TargetRecord[], date: LocalDate): Target[] {
  return TARGET_NUTRIENTS.flatMap((code) => {
    const row = inForce(rows, code, "target", date);
    return row === undefined || row.amount === null ? [] : [{ code, kind: row.kind, amount: toNumber(row.amount) }];
  });
}

/** The limits and minima on a day. */
export function limitsOn(rows: readonly TargetRecord[], date: LocalDate): Limit[] {
  return LimitCode.options.flatMap((code) => {
    const row = inForce(rows, subjectOf(code), LIMITS[code].kind, date);
    return row === undefined || row.amount === null ? [] : [{ code, amount: toNumber(row.amount) }];
  });
}

/** A new row for a limit, or a change to today's. */
export function limitRow(person: PersonId, code: LimitCode, amount: PerDay | null, origin: TargetOrigin, today: LocalDate, stamp: Timestamp, same: TargetRecord | undefined): TargetRecord {
  const { subject, kind, unit } = LIMITS[code];
  return {
    id: same?.id ?? newId(TargetId),
    person_id: person,
    nutrient_code: "nutrient" in subject ? subject.nutrient : null,
    food_group_code: "food_group" in subject ? subject.food_group : null,
    kind,
    amount,
    unit,
    origin,
    valid_from: today,
    created_at: same?.created_at ?? stamp,
    updated_at: same === undefined ? stamp : nextVersion(stamp, same.updated_at),
  };
}

/**
 * I2: gives a person the guideline's limits and minima, from today. Only where they never had a row, so it happens
 * once and an emptied box stays empty. Says whether anything was filled in.
 */
export async function fillGuideline(tx: NutritionTransaction, person: PersonId, today: LocalDate, stamp: Timestamp): Promise<boolean> {
  const rows = await tx.listTargets(person);
  const missing = GUIDELINE.rules.filter(
    (rule) => !rows.some((row) => (row.nutrient_code ?? row.food_group_code) === subjectOf(rule.limit) && row.kind === LIMITS[rule.limit].kind),
  );
  for (const rule of missing) {
    await tx.putTarget(limitRow(person, rule.limit, perDay.of(rule.amount), "guideline", today, stamp, undefined));
  }
  return missing.length > 0;
}
