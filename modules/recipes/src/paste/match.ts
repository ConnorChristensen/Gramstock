// A pasted line's food, and an ingredient's step (E9a). Both compare folded words (`shared/src/text.ts`), a word
// also matching its simple plural. A food is found by its name only: nothing here knows one food from another.
import { foldedWords } from "@gramstock/shared/text";
import type { FoodId } from "@gramstock/shared/ids";
import type { IngredientLine } from "./lines.ts";
import { DESCRIBING, FORMS } from "./words.ts";

/** A food a line may mean. The caller leaves out those it may not: deleted ones, one meal's dish, the recipe's own. */
export interface Candidate {
  readonly id: FoodId;
  readonly kind: "product" | "category";
  readonly name: string;
}

export interface Found {
  readonly id: FoodId;
  /** Whether the food's name has the line's describing words in it or not. */
  readonly kept: "phrase" | "name";
}

function plural(word: string, of: string): boolean {
  return word === `${of}s` || word === `${of}es` || word === `${of}en` || (of.endsWith("y") && word === `${of.slice(0, -1)}ies`);
}

function same(a: string, b: string): boolean {
  return a === b || plural(a, b) || plural(b, a);
}

function sameWords(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((word, index) => same(word, b[index] ?? ""));
}

/** Whether taking only describing words away from `line` leaves `food`. */
function leaves(line: readonly string[], food: readonly string[]): boolean {
  let at = 0;
  for (const word of line) {
    if (at < food.length && same(word, food[at] ?? "")) {
      at += 1;
    } else if (!DESCRIBING.has(word)) {
      return false;
    }
  }
  return at === food.length && food.length > 0;
}

/** A category wins from a product of the same name (E1a); two equal matches are none. */
function oneOf(matches: readonly Candidate[]): Candidate | null {
  const categories = matches.filter((food) => food.kind === "category");
  const [first, second] = categories.length > 0 ? categories : matches;
  return second === undefined ? (first ?? null) : null;
}

/** Makes a finder over these foods, their names folded once. */
export function foodFinder(foods: readonly Candidate[]): (line: IngredientLine) => Found | null {
  const folded = foods.map((food) => ({ food, words: foldedWords(food.name) }));
  const named = (words: readonly string[]) => folded.filter((entry) => entry.words.length > 0 && sameWords(words, entry.words));
  return (line) => {
    const words = foldedWords(line.phrase);
    // A food whose name starts with a number ("7 Up") is the whole line, before any of it is taken for an amount.
    const whole = named(foldedWords(line.text));
    const exact = whole.length > 0 ? whole : named(words);
    if (exact.length > 0) {
      const found = oneOf(exact.map((entry) => entry.food));
      return found === null ? null : { id: found.id, kept: "phrase" };
    }
    const without = folded.filter((entry) => leaves(words, entry.words));
    // The food that keeps the most of the line's words: "Fresh parsley" before "Parsley".
    const most = Math.max(0, ...without.map((entry) => entry.words.length));
    const found = oneOf(without.filter((entry) => entry.words.length === most).map((entry) => entry.food));
    return found === null ? null : { id: found.id, kept: "name" };
  };
}

/** Where `name` stands among a step's words, at places nothing longer has taken. */
function places(step: readonly string[], name: readonly string[], taken: ReadonlySet<number>): number[] {
  return step.flatMap((_word, start) =>
    name.every((word, index) => !taken.has(start + index) && same(word, step[start + index] ?? "")) ? [start] : [],
  );
}

/** What a step may call an ingredient: its names, and the one word each comes down to. */
function shortest(name: readonly string[]): string[] {
  const words = name.length > 1 && FORMS.has(name.at(-1) ?? "") ? name.slice(0, -1) : name;
  return words.slice(-1);
}

/**
 * The step each ingredient goes in, by index: the first that names it in full, else the first with its last word,
 * else the first step. Longer names go first and keep their words: "peanut butter" isn't butter. `names` holds
 * what each ingredient is called: in the line, and as its food.
 */
export function placeInSteps(steps: readonly string[], names: readonly (readonly string[])[]): number[] {
  const stepWords = steps.map((step) => foldedWords(step));
  const taken = stepWords.map(() => new Set<number>());
  const called = names.map((list) => list.map((name) => foldedWords(name)).filter((words) => words.length > 0));
  const at: (number | null)[] = names.map(() => null);
  const longest = (index: number) => Math.max(0, ...(called[index] ?? []).map((words) => words.length));
  const order = [...names.keys()].sort((a, b) => longest(b) - longest(a) || a - b);

  for (const index of order) {
    const claimed: [number, number, number][] = [];
    for (const [step, words] of stepWords.entries()) {
      for (const name of called[index] ?? []) {
        for (const start of places(words, name, taken[step] ?? new Set())) {
          claimed.push([step, start, name.length]);
          at[index] ??= step;
        }
      }
    }
    for (const [step, start, length] of claimed) {
      for (let place = start; place < start + length; place += 1) {
        taken[step]?.add(place);
      }
    }
  }
  return at.map((found, index) => {
    if (found !== null) {
      return found;
    }
    const step = stepWords.findIndex((words, position) => (called[index] ?? []).some((name) => places(words, shortest(name), taken[position] ?? new Set()).length > 0));
    return Math.max(0, step);
  });
}
