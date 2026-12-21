// Amounts in stock: a caller's plain number becomes the unit of the product's measure (grams or
// millilitres), and sums come back as that unit. Everything inside is whole thousandths (ERD section 9).
import { Grams, gram } from "@gramstock/shared/amounts/gram";
import { Millilitres, millilitre } from "@gramstock/shared/amounts/millilitre";
import { AmountError } from "@gramstock/shared/amounts/shared";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { PackageAmount } from "@gramstock/stock-contract/records";
import { fail } from "./support.ts";

/** An amount typed by a caller, in g or ml as the measure says. Zero, negative, huge and more-than-3-decimals amounts are refused with a code. */
export function amountIn(measure: Measure, value: number, field: string): PackageAmount {
  if (value === 0) {
    return fail({ code: "invalid_input", field, reason: "too_small" });
  }
  try {
    return measure === "g" ? gram.of(value) : millilitre.of(value);
  } catch (error) {
    if (error instanceof AmountError) {
      return fail({ code: "invalid_amount", field, reason: error.code });
    }
    throw error;
  }
}

/** A sum of thousandths as an amount of the measure. */
export function sumIn(measure: Measure, thousandths: number): PackageAmount {
  return measure === "g" ? Grams.parse(thousandths) : Millilitres.parse(thousandths);
}
