// K6: checking what a provider answered. Each line exactly once and every category number in the list, or none of it
// is used: nothing is repaired or guessed.
import { z } from "zod";

const Matches = z.array(
  z.object({
    line: z.int(),
    /** The ingredient's plain name; empty where the line names no food. It is looked up as one line. */
    name: z.string().max(100).regex(/^[^\r\n]*$/u),
    category: z.int().nullable(),
  }),
);

export interface Match {
  readonly name: string;
  /** The place of the category in the request, from 0. */
  readonly category: number | null;
}

/** The matches in the order of the lines, or null when the answer isn't as asked. */
export function checkAnswer(answer: unknown, lines: number, categories: number): Match[] | null {
  const parsed = Matches.safeParse(answer);
  if (!parsed.success || parsed.data.length !== lines) {
    return null;
  }
  const byLine = new Map(parsed.data.map((match) => [match.line, match]));
  const found: Match[] = [];
  for (let number = 1; number <= lines; number += 1) {
    const match = byLine.get(number);
    if (match === undefined || (match.category !== null && (match.category < 1 || match.category > categories))) {
      return null;
    }
    found.push({ name: match.name.trim(), category: match.category === null ? null : match.category - 1 });
  }
  return found;
}
