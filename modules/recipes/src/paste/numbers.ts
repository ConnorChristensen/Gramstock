// The quantity a pasted line starts with, read only as far as it says: enough to tell the amount from the name.

/** A quantity at the start of a text. `value` is null when it can be read two ways ("1,000") or is a range. */
export interface Quantity {
  readonly value: number | null;
  /** How many characters it takes. */
  readonly length: number;
}

const FRACTIONS: ReadonlyMap<string, number> = new Map([
  ["½", 1 / 2], ["⅓", 1 / 3], ["⅔", 2 / 3], ["¼", 1 / 4], ["¾", 3 / 4], ["⅕", 1 / 5], ["⅖", 2 / 5], ["⅗", 3 / 5],
  ["⅘", 4 / 5], ["⅙", 1 / 6], ["⅚", 5 / 6], ["⅛", 1 / 8], ["⅜", 3 / 8], ["⅝", 5 / 8], ["⅞", 7 / 8],
]);
const ONE_FRACTION = `[${[...FRACTIONS.keys()].join("")}]`;

// In order: a whole number with a fraction ("1 1/2", "1½"), a fraction, a fraction sign, a number with separators.
const NUMBER = new RegExp(`^(?:(\\d+)(?:\\s+|\\s*(?=${ONE_FRACTION})))?(?:(\\d+)\\s*[/⁄]\\s*(\\d+)|(${ONE_FRACTION}))|^\\d+(?:[.,]\\d+)*`, "u");

/** "1,000" and "1.000" are one to some and a thousand to others. */
const TWO_WAYS = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/u;

function plain(text: string): number | null {
  if (TWO_WAYS.test(text) || !/^\d+(?:[.,]\d+)?$/u.test(text)) {
    return null;
  }
  return Number(text.replace(",", "."));
}

/** The number at the start of `text`, or null if it starts with none. */
export function readNumber(text: string): Quantity | null {
  const found = NUMBER.exec(text);
  if (found === null) {
    return null;
  }
  const [all, whole, top, bottom, sign] = found;
  if (sign !== undefined) {
    return { value: Number(whole ?? 0) + (FRACTIONS.get(sign) ?? 0), length: all.length };
  }
  if (top !== undefined && bottom !== undefined) {
    return { value: Number(bottom) === 0 ? null : Number(whole ?? 0) + Number(top) / Number(bottom), length: all.length };
  }
  return { value: plain(all), length: all.length };
}
