// Marking a value against a target (F6). A target is missed on both sides, a minimum only from below, a limit only from
// above. A range is judged at both ends; if they differ, the average's mark stands. With part of the value unknown,
// only what the known part already settles is marked.
import type { TargetKind } from "@gramstock/nutrition-contract/records";
import type { Mark, NutrientValue } from "@gramstock/nutrition-contract/values";

export interface Percents {
  readonly on_target_percent: number;
  readonly close_percent: number;
}

/** Floating-point noise from adding up must not push a value over a boundary it is on. */
const NOISE = 1e-6;

type Judged = Extract<Mark, { side: unknown }>;

function judged(value: number, amount: number, kind: TargetKind, percents: Percents): Omit<Judged, "could_be"> {
  const difference = value - amount;
  const missed = kind === "min" ? Math.max(0, -difference) : kind === "max" ? Math.max(0, difference) : Math.abs(difference);
  const within = (percent: number) => missed * 100 - amount * percent <= NOISE;
  if (within(percents.on_target_percent)) {
    return { status: "on", side: null };
  }
  return { status: within(percents.close_percent) ? "close" : "off", side: difference > 0 ? "over" : "under" };
}

export function judge(value: NutrientValue, amount: number, kind: TargetKind, percents: Percents): Mark {
  if (value.status === "unknown") {
    return { status: "data_missing", missing: value.missing };
  }
  const { min, avg, max } = value.range;
  if (value.status === "at_least") {
    if (kind === "min") {
      return min - amount >= -NOISE ? { status: "on", side: null, could_be: false } : { status: "data_missing", missing: value.missing };
    }
    const known = judged(min, amount, kind, percents);
    return known.side === "over" ? { ...known, could_be: false } : { status: "data_missing", missing: value.missing };
  }
  const low = judged(min, amount, kind, percents);
  const high = judged(max, amount, kind, percents);
  const same = low.status === high.status && low.side === high.side;
  return { ...(same ? low : judged(avg, amount, kind, percents)), could_be: !same };
}
