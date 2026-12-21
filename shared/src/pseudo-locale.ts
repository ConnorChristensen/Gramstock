// Pseudo-locales (ERD section 13, rule 8): two test languages made from the English messages, so a screen that hard-codes text, cuts a longer
// label off or does not mirror fails an end-to-end test. `en-XA` has accented letters and text 40 % longer; `en-XB` is that text forced right to
// left. Both keep ICU syntax intact (argument names, plural words, `#`) so the messages still format.
// No runtime-specific APIs: the screens' message files and the end-to-end tests both use it.

export const PSEUDO_LOCALES = ["en-XA", "en-XB"] as const;
export type PseudoLocale = (typeof PSEUDO_LOCALES)[number];

const PLAIN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ACCENTED = "àƀçðéƒĝĥíĵķłɱñóþǫŕšťûṽŵẋýžÀßÇÐÉḞĜĤÍĴĶĿṀÑÓÞǪŔŠŤÛṼŴẊÝŽ";
const SHOWN = new Set(Array.from(ACCENTED));
const ACCENT = new Map(Array.from(PLAIN).map((letter, index) => [letter, Array.from(ACCENTED)[index] ?? letter]));

/** Marks text to display right to left whatever its letters are (RIGHT-TO-LEFT OVERRIDE ... POP DIRECTIONAL FORMATTING). */
const RTL_START = "\u202E";
const RTL_END = "\u202C";

/** Whether a language is written right to left, so a page sets `dir` from it. Only the pseudo-locale for now; real languages are added with their messages. */
export function isRightToLeft(locale: string): boolean {
  return locale === "en-XB";
}

/** Index of the `}` closing the `{` at `open`, or the end of the text if it never closes. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "{") {
      depth += 1;
    } else if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return text.length - 1;
}

/** Splits the inside of an argument at its top-level commas: `count, plural, one {…} other {…}` gives three parts. */
function splitArgument(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index];
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
    } else if (char === "," && depth === 0 && parts.length < 2) {
      parts.push(inner.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(inner.slice(start));
  return parts;
}

/** The accented text of a message, the arguments left as they are and the texts inside plural and select cases accented. */
function accent(message: string): string {
  let result = "";
  let index = 0;
  while (index < message.length) {
    const char = message[index] ?? "";
    if (char !== "{") {
      result += ACCENT.get(char) ?? char;
      index += 1;
      continue;
    }
    const end = closing(message, index);
    const parts = splitArgument(message.slice(index + 1, end));
    const kind = (parts[1] ?? "").trim();
    result += kind === "plural" || kind === "select" || kind === "selectordinal" ? `{${parts[0] ?? ""},${parts[1] ?? ""},${accentCases(parts[2] ?? "")}}` : message.slice(index, end + 1);
    index = end + 1;
  }
  return result;
}

/** `one {# day} other {# days}`: the selectors are kept, the text inside each case is accented. */
function accentCases(cases: string): string {
  let result = "";
  let index = 0;
  while (index < cases.length) {
    const char = cases[index] ?? "";
    if (char !== "{") {
      result += char;
      index += 1;
      continue;
    }
    const end = closing(cases, index);
    result += `{${accent(cases.slice(index + 1, end))}}`;
    index = end + 1;
  }
  return result;
}

/** One message in a pseudo-locale: accented, about 40 % longer, and forced right to left for `en-XB`. */
export function pseudoLocalize(message: string, locale: PseudoLocale): string {
  const accented = accent(message);
  // The padding is counted from the letters that were accented: the ones a person reads, not argument names or plural words.
  const padded = `${accented}${"~".repeat(Math.ceil(Array.from(accented).filter((char) => SHOWN.has(char)).length * 0.4))}`;
  return locale === "en-XB" ? `${RTL_START}${padded}${RTL_END}` : padded;
}

/** Every message of a language in a pseudo-locale. */
export function pseudoMessages(messages: Readonly<Record<string, string>>, locale: PseudoLocale): Record<string, string> {
  return Object.fromEntries(Object.entries(messages).map(([key, message]) => [key, pseudoLocalize(message, locale)]));
}
