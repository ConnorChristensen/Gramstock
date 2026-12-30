// E9c: what the Convert page works out from what is typed: whether an amount can be read, whether it is far from the
// one AI worked out, and what density a weight typed for a volume gives the food (B8).

/** E9b: what one of a recipe's volume units holds, in ml. */
const VOLUME_ML = { cup: 240, tbsp: 15, tsp: 5, ml: 1 } as const;
/** A density that differs from the food's own by more than this share of it is asked about. */
const ASKED_FROM = 0.05;
/** An amount this many times more or less than AI's is worth a look at the scale. */
const FAR = 3;
/** The largest density a food can have, in g per ml. */
const MOST = 100;

/** A typed amount: up to 3 decimals, either decimal separator, above 0. Null when it isn't one. */
export function typedAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed.replace(",", "."));
  return value > 0 ? value : null;
}

/** Whether a typed amount is far above or far below the one AI worked out. */
export function farFrom(value: number, suggested: number): "more" | "less" | null {
  return value >= suggested * FAR ? "more" : value <= suggested / FAR ? "less" : null;
}

/** The volume a line's original measure is, in ml; null when it isn't a volume. */
export function volumeOf(amount: number | null, unit: string | null): number | null {
  if (amount === null) {
    return null;
  }
  return unit === "cup" || unit === "tbsp" || unit === "tsp" || unit === "ml" ? amount * VOLUME_ML[unit] : null;
}

export type Proposal =
  /** The food has no density, so this one becomes it. */
  | { readonly kind: "sets"; readonly density: number }
  /** It has one that differs: the person says whether to update it. */
  | { readonly kind: "differs"; readonly density: number; readonly current: number };

/** What `grams` weighed for `ml` says of a food's density; `current` is null where the food has none. */
export function proposalOf(grams: number, ml: number, current: number | null): Proposal | null {
  const density = Math.round((grams / ml) * 100) / 100;
  if (density <= 0 || density > MOST) {
    return null;
  }
  if (current === null) {
    return { kind: "sets", density };
  }
  return Math.abs(density - current) > current * ASKED_FROM ? { kind: "differs", density, current } : null;
}
