// How a product is shown, from the pattern its reader chose (B19). Used by every screen that names a product.
export const DEFAULT_PRODUCT_NAME_FORMAT = "{name} - {amount} - ({brand})";

export interface ProductNameParts {
  readonly name: string;
  /** The package size already formatted in the reader's locale, or null if the product has none. */
  readonly amount: string | null;
  readonly brand: string | null;
}

const PLACEHOLDER = /\{(name|amount|brand)\}/u;
/** Brackets and quotes a literal starts with that close the part before it. */
const CLOSING = /^(?:\s*[\p{Pe}\p{Pf}])*/u;
/** Brackets and quotes a literal ends with that open the part after it. */
const OPENING = /(?:[\p{Ps}\p{Pi}]\s*)*$/u;

/**
 * Fills in `pattern`. A part the product lacks is left out with the brackets around it and the separator before it
 * (after it, when it would have come first). Everything else shows as typed.
 */
export function formatProductName(pattern: string, parts: ProductNameParts): string {
  // Splitting on a captured group gives literal, key, literal, ..., literal.
  const pieces = pattern.split(PLACEHOLDER);
  let lead = "";
  let body = "";
  let tail = "";
  // What is left of the literal before the current placeholder once its brackets are taken off.
  let separator = "";
  let opening = "";
  for (let index = 0; index < pieces.length; index += 2) {
    const literal = pieces[index] ?? "";
    const closing = index === 0 ? "" : (CLOSING.exec(literal)?.[0] ?? "");
    const rest = literal.slice(closing.length);
    const key = pieces[index + 1];
    const nextOpening = key === undefined ? "" : (OPENING.exec(rest)?.[0] ?? "");
    const between = rest.slice(0, rest.length - nextOpening.length);
    const previousKey = pieces[index - 1];
    if (previousKey === "name" || previousKey === "amount" || previousKey === "brand") {
      const value = parts[previousKey];
      if (value !== null) {
        body += `${body === "" ? "" : separator}${opening}${value}${closing}`;
      }
    }
    if (index === 0) {
      lead = between;
    }
    if (key === undefined) {
      tail = index === 0 ? "" : between;
    }
    separator = between;
    opening = nextOpening;
  }
  return `${lead}${body}${tail}`.trim();
}
