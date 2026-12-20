// Amounts with their unit (ERD section 11): `Grams` and `Millilitres` are different types, so adding ml to g
// fails to compile, and converting between them needs a density, explicitly, elsewhere.
// Inside the program an amount is a whole number of thousandths (1.3 ml is 1300), so sums and
// differences are exact. On the wire it is a JSON number in g or ml with at most 3 decimals, and
// anything else is refused, never rounded (decision: amounts are whole thousandths).
import { z } from "zod";

/** Thousandths in one gram or millilitre. */
const SCALE = 1000;
/** The largest amount, in g or ml. Keeps thousandths well inside what JavaScript holds exactly. */
export const MAX_AMOUNT = 1_000_000_000;

/** What an amount can go wrong with. Codes, not sentences: the UI words them (ERD section 13). */
export type AmountErrorCode = "not_a_number" | "negative_amount" | "too_many_decimals" | "amount_too_large";

export class AmountError extends Error {
  readonly code: AmountErrorCode;
  constructor(code: AmountErrorCode) {
    super(code);
    this.name = "AmountError";
    this.code = code;
  }
}

/** The measure of a food: grams or millilitres (B1). Amounts of the food are in this unit. */
export const Measure = z.enum(["g", "ml"]);
export type Measure = z.infer<typeof Measure>;

/** Whole thousandths of a gram. */
export const Grams = z.int().nonnegative().brand<"Grams">();
export type Grams = z.infer<typeof Grams>;

/** Whole thousandths of a millilitre. */
export const Millilitres = z.int().nonnegative().brand<"Millilitres">();
export type Millilitres = z.infer<typeof Millilitres>;

export type Amount = Grams | Millilitres;

/** Whole thousandths of the plain number `value` (g or ml), or an AmountError. */
function toThousandths(value: number): number {
  if (!Number.isFinite(value)) {
    throw new AmountError("not_a_number");
  }
  if (value < 0) {
    throw new AmountError("negative_amount");
  }
  if (value > MAX_AMOUNT) {
    throw new AmountError("amount_too_large");
  }
  // A number with at most 3 decimals equals itself rounded to 3 decimals.
  if (Number(value.toFixed(3)) !== value) {
    throw new AmountError("too_many_decimals");
  }
  return Math.round(value * SCALE);
}

/** 1.3 g as `Grams`. Throws an AmountError for a negative, huge or more-than-3-decimals number. */
export function grams(value: number): Grams {
  return Grams.parse(toThousandths(value));
}

/** 500 ml as `Millilitres`. Throws like `grams`. */
export function millilitres(value: number): Millilitres {
  return Millilitres.parse(toThousandths(value));
}

/** The plain number in g or ml of an amount, as the API carries it. */
export function toNumber(amount: Amount): number {
  return amount / SCALE;
}

/** Whole thousandths of a sum or difference, checked against the largest amount. */
function checkedThousandths(thousandths: number): number {
  if (thousandths < 0) {
    throw new AmountError("negative_amount");
  }
  if (thousandths > MAX_AMOUNT * SCALE) {
    throw new AmountError("amount_too_large");
  }
  return thousandths;
}

// Arithmetic has one function per unit rather than one generic one: building a `Grams` from a number
// has to go through the `Grams` schema, and a generic function can't, without a type assertion.

/** The sum of two amounts of grams. Throws `amount_too_large` over the maximum. */
export function addGrams(a: Grams, b: Grams): Grams {
  return Grams.parse(checkedThousandths(a + b));
}

/** The sum of two amounts of millilitres. Throws `amount_too_large` over the maximum. */
export function addMillilitres(a: Millilitres, b: Millilitres): Millilitres {
  return Millilitres.parse(checkedThousandths(a + b));
}

/** `a` minus `b`, in grams. Throws `negative_amount` if `b` is larger: the caller checks first. */
export function subtractGrams(a: Grams, b: Grams): Grams {
  return Grams.parse(checkedThousandths(a - b));
}

/** `a` minus `b`, in millilitres. Throws `negative_amount` if `b` is larger: the caller checks first. */
export function subtractMillilitres(a: Millilitres, b: Millilitres): Millilitres {
  return Millilitres.parse(checkedThousandths(a - b));
}

/** Negative if `a` is smaller than `b`, zero if equal, positive if larger. */
export function compareAmounts<A extends Amount>(a: A, b: A): number {
  return a - b;
}

/** Reads a wire number into whole thousandths, or reports the AmountError's code as the validation issue. */
function decode(value: number, ctx: z.core.ParsePayload<number>): number {
  try {
    return toThousandths(value);
  } catch (error) {
    if (error instanceof AmountError) {
      ctx.issues.push({ code: "custom", message: error.code, input: value });
      return z.NEVER;
    }
    throw error;
  }
}

/** Writes whole thousandths back as the plain number the API carries. */
function encode(thousandths: number): number {
  return thousandths / SCALE;
}

/** The wire form of `Grams`: a JSON number in g, read into whole thousandths and written back as a number. */
export const GramsOnTheWire = z.codec(z.number(), Grams, { decode, encode });

/** The wire form of `Millilitres`: a JSON number in ml. */
export const MillilitresOnTheWire = z.codec(z.number(), Millilitres, { decode, encode });

/** A teaspoon is 5 ml, built in for every food (B7a). */
export const TEASPOON: Millilitres = millilitres(5);
/** A tablespoon is 15 ml, built in for every food (B7a). */
export const TABLESPOON: Millilitres = millilitres(15);
