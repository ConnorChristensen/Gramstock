// What grams and millilitres have in common (ERD section 11): the error codes, the measure, the
// conversion between plain numbers and whole thousandths, and `makeUnit`, which builds each unit's
// operations from its branded schema. The units themselves are in `gram.ts` and `millilitre.ts`.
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

/** An amount of any unit: a number branded with its unit, such as `Grams` or `Millilitres`. A bare number is not one. */
export type Amount = number & z.core.$brand<string>;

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

/** The plain number in g or ml of an amount, as the API carries it. */
export function toNumber(amount: Amount): number {
  return amount / SCALE;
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

/**
 * Everything a unit of amount can do, built from its branded schema. One factory serves every unit:
 * the branded type comes out of parsing with the schema, so no type assertion is needed, and the
 * units stay different types.
 */
export function makeUnit<A extends Amount>(schema: z.core.$ZodType<A, number>) {
  return {
    /** An amount from a plain number in g or ml, e.g. 1.3 g. Throws an AmountError for a negative, huge or more-than-3-decimals number. */
    of: (value: number): A => z.parse(schema, toThousandths(value)),
    /** The sum of two amounts. Throws `amount_too_large` over the maximum. */
    add: (a: A, b: A): A => z.parse(schema, checkedThousandths(a + b)),
    /** `a` minus `b`. Throws `negative_amount` if `b` is larger: the caller checks first. */
    subtract: (a: A, b: A): A => z.parse(schema, checkedThousandths(a - b)),
    /** The wire form: a JSON number, read into whole thousandths and written back as a number. */
    onTheWire: z.codec(z.number(), schema, { decode, encode }),
  };
}

/**
 * The wire form of an amount in a response: a JSON number in g or ml, at most 3 decimals. Requests are
 * checked by the module itself, which names the refusal (`too_many_decimals`); this schema describes
 * and checks what the module sends. `toNumber` makes one from an amount.
 */
export const WireAmount = z.number().min(0).max(MAX_AMOUNT);
export type WireAmount = z.infer<typeof WireAmount>;
