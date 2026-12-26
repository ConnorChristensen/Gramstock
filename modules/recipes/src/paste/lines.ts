// The pasted ingredients box as lines (E9a): each is an ingredient or a heading, read only as far as it says.
// A line's name and note are for finding its food; the line itself is kept as pasted.
import { foldText } from "@gramstock/shared/text";
import { readNumber } from "./numbers.ts";
import type { Quantity } from "./numbers.ts";
import { ARTICLES, CONTAINERS, DESCRIBING, METRIC, OF, OPTIONAL, TO_TASTE, UNITS } from "./words.ts";

/** An amount the line states in g, kg, ml or l, in g or ml. */
export interface Stated {
  readonly amount: number;
  readonly measure: "g" | "ml";
}

export interface IngredientLine {
  readonly kind: "ingredient";
  /** The line as pasted, without the space around it. */
  readonly text: string;
  /** What is left without the amount, the unit and the notes: "melted butter". */
  readonly phrase: string;
  /** The phrase without the words that only say how it is picked or prepared: "butter". */
  readonly name: string;
  /** Those words: ["melted"]. */
  readonly describing: readonly string[];
  /** The note besides them: what the food comes in, what follows a comma or stands in brackets. */
  readonly notes: readonly string[];
  readonly optional: boolean;
  readonly stated: Stated | null;
}

export type PastedLine = IngredientLine | { readonly kind: "heading"; readonly text: string };

/** The note of a line whose food's name keeps its describing words ("phrase") or doesn't ("name"). */
export function noteOf(line: IngredientLine, kept: "phrase" | "name"): string | null {
  const parts = kept === "phrase" ? line.notes : [...line.describing, ...line.notes];
  return parts.length === 0 ? null : parts.join(", ");
}

const BULLETS = /^(?:\s*(?:[-–—*•·▪▫◦‣▢□☐☑✓✔]|\[[ x]?\]))+\s*/u;
const BRACKETS = /[([]([^()[\]]*)[)\]]/gu;
/** A comma that isn't a decimal one. */
const COMMA = /\s*[,;](?!\d)\s*/u;
/** A word, with the dot of an abbreviation. */
const WORD = /^(\p{L}+)\.?(?![\p{L}\p{N}-])/u;
const TIMES = /^\s*[x×]\s*(?=[\d½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/u;
const RANGE = /^\s*(?:[-–—]|(?:to|or|tot|à)\s)\s*/u;

/** The word `text` starts with if `known` takes it, folded, and how long it is with the space after it. */
function wordFrom(text: string, known: (word: string) => boolean): { word: string; raw: string; length: number } | null {
  const found = WORD.exec(text);
  const raw = found?.[1];
  if (found === null || raw === undefined) {
    return null;
  }
  const word = foldText(raw);
  return known(word) ? { word, raw, length: found[0].length + text.slice(found[0].length).search(/\S|$/u) } : null;
}

const isUnit = (word: string) => METRIC.has(word) || UNITS.has(word);

/** A number, or a range of them, which says no one amount. */
function readQuantity(text: string): Quantity | null {
  const first = readNumber(text);
  // "2-inch" and "3%" count nothing.
  if (first === null || /^(?:%|-\p{L})/u.test(text.slice(first.length)) || /^0\d/u.test(text)) {
    return null;
  }
  let end = first.length;
  // "200 g - 250 g" repeats the unit; "2 of 3" is Dutch for "2 or 3".
  const afterSpace = text.slice(end).search(/\S|$/u);
  const unit = wordFrom(text.slice(end + afterSpace), isUnit);
  const past = unit === null ? end : end + afterSpace + unit.length;
  const range = RANGE.exec(text.slice(past)) ?? (unit === null ? /^\s+of\s+/u.exec(text.slice(past)) : null);
  const second = range === null ? null : readNumber(text.slice(past + range[0].length));
  if (range !== null && second !== null) {
    end = past + range[0].length + second.length;
    return { value: null, length: end };
  }
  return first;
}

/** g, kg, ml or l of `value`, if that is a whole number of thousandths. */
function statedOf(value: number | null, unit: string): Stated | null {
  const metric = METRIC.get(unit);
  if (value === null || metric === undefined) {
    return null;
  }
  const thousandths = value * metric.factor * 1000;
  return value > 0 && Math.abs(thousandths - Math.round(thousandths)) < 1e-6 ? { amount: Math.round(thousandths) / 1000, measure: metric.measure } : null;
}

/** The amount and unit a text starts with, and what comes after them. */
function readAmount(body: string): { stated: Stated | null; containers: string[]; extra: string[]; rest: string } {
  let rest = body;
  const containers: string[] = [];
  const extra: string[] = [];
  const eat = (length: number) => {
    rest = rest.slice(length).replace(/^\s+/u, "");
  };

  const article = wordFrom(rest, (word) => ARTICLES.has(word));
  if (article !== null && wordFrom(rest.slice(article.length), (word) => isUnit(word) || CONTAINERS.has(word)) !== null) {
    eat(article.length);
  }
  let quantity = readQuantity(rest);
  let value = quantity?.value ?? null;
  if (quantity !== null) {
    eat(quantity.length);
    // "2 x 400 g": two of 400 g.
    const times = TIMES.exec(rest);
    const each = times === null ? null : readQuantity(rest.slice(times[0].length));
    if (times !== null && each !== null) {
      eat(times[0].length + each.length);
      value = value === null || each.value === null ? null : value * each.value;
      quantity = each;
    }
  }

  let stated: Stated | null = null;
  // A unit with nothing after it is the name: "3 cloves".
  const unit = wordFrom(rest, isUnit);
  if (unit !== null && rest.length > unit.length && (quantity !== null || article !== null || UNITS.has(unit.word))) {
    eat(unit.length);
    stated = statedOf(value, unit.word);
    // "250 g/9 oz": the same amount again.
    const other = /^\/\s*/u.exec(rest);
    const again = other === null ? null : readQuantity(rest.slice(other[0].length));
    if (other !== null && again !== null) {
      const start = other[0].length;
      const space = rest.slice(start + again.length).search(/\S|$/u);
      const its = wordFrom(rest.slice(start + again.length + space), isUnit);
      const end = start + again.length + (its === null ? 0 : space + its.length);
      extra.push(rest.slice(start, end).trim());
      eat(end);
    }
  }
  for (let found = wordFrom(rest, (word) => CONTAINERS.has(word)); found !== null && rest.length > found.length; found = wordFrom(rest, (word) => CONTAINERS.has(word))) {
    containers.push(found.raw);
    eat(found.length);
  }
  const of = unit === null && containers.length === 0 ? null : wordFrom(rest, (word) => OF.has(word));
  if (of !== null) {
    eat(of.length);
  }
  return { stated, containers, extra, rest };
}

function ingredientOf(text: string): IngredientLine | null {
  let body = text.replace(BULLETS, "").trim();
  if (body === "") {
    return null;
  }
  let optional = false;
  /** A part of the note without "optional", which sets the line's mark instead. */
  const unmarked = (part: string): string =>
    part
      .replace(/\p{L}+/gu, (word) => {
        if (!OPTIONAL.has(foldText(word))) {
          return word;
        }
        optional = true;
        return "";
      })
      .replace(/^[\s:,.–—-]+|[\s:,–—-]+$/gu, "");

  const bracketed: string[] = [];
  body = body.replace(BRACKETS, (_all, inside: string) => {
    bracketed.push(inside);
    return " ";
  }).replace(/\s+/gu, " ").trim();
  const before = /^(\p{L}+)\s*:?\s+/u.exec(body);
  if (before?.[1] !== undefined && OPTIONAL.has(foldText(before[1]))) {
    optional = true;
    body = body.slice(before[0].length);
  }

  const { stated, containers, extra, rest } = readAmount(body);
  const [first = "", ...after] = rest.split(COMMA);
  const trailing: string[] = [];
  let phrase = unmarked(first);
  for (const words of TO_TASTE) {
    const at = foldText(phrase).endsWith(` ${words}`) ? phrase.length - words.length : -1;
    if (at >= 0) {
      trailing.push(phrase.slice(at));
      phrase = phrase.slice(0, at).trim();
    }
  }
  // Nothing but an amount: the line is its own name.
  phrase = phrase === "" ? text.replace(BULLETS, "").trim() : phrase;

  const words = phrase.split(" ");
  const describing: string[] = [];
  while (words.length > 1 && DESCRIBING.has(foldText(words[0] ?? ""))) {
    describing.push(words.shift() ?? "");
    if (words.length > 2 && ["and", "en"].includes(foldText(words[0] ?? ""))) {
      words.shift();
    }
  }
  const notes = [...containers, ...extra, ...trailing, ...[...after, ...bracketed].map(unmarked)].filter((part) => part !== "");
  return { kind: "ingredient", text, phrase, name: words.join(" "), describing, notes, optional, stated };
}

/** The lines of the box, empty ones left out. A line ending in a colon with no number is a heading. */
export function readLines(box: string): PastedLine[] {
  return box.split(/\r\n|\r|\n/u).flatMap((line): PastedLine[] => {
    const text = line.trim();
    if (text.endsWith(":") && !/\p{N}/u.test(text)) {
      return [{ kind: "heading", text }];
    }
    const ingredient = ingredientOf(text);
    return ingredient === null ? [] : [ingredient];
  });
}
