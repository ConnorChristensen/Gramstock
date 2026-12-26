// A recipe line's amount in its food's measure. Today a line is typed in that measure, so it is the amount itself; spoons
// and the assumed density (B7a, B8a) will change it here and nowhere else.
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { Grams } from "@gramstock/shared/amounts/gram";
import type { Millilitres } from "@gramstock/shared/amounts/millilitre";

export function amountInMeasure(amount: Grams | Millilitres): number {
  return toNumber(amount);
}
