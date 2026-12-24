// What was answered about packages past their date (D7a), from the question to the saved cook. It is this browser
// tab's own, like cook mode's ticks, and good for the day only: the next cook asks again.
import { z } from "zod";
import { PackageId } from "@gramstock/shared/ids";

const Answers = z.object({
  /** The device's day it was answered on. */
  day: z.string(),
  use: z.array(PackageId),
  leave: z.array(PackageId),
  /** The batch cooking went ahead for, in g (null: the recipe's own), once the questions were done with; null before. */
  ahead: z.object({ make: z.number().nullable() }).nullable(),
});
export type Answers = z.infer<typeof Answers>;

const today = () => new Date().toDateString();
const none = (): Answers => ({ day: today(), use: [], leave: [], ahead: null });
const keyOf = (recipeId: string) => `gramstock.dates.${recipeId}`;

/** A browser that refuses storage still asks: the answers then last as long as the page. */
export function readAnswers(recipeId: string): Answers {
  try {
    const parsed = Answers.safeParse(JSON.parse(window.sessionStorage.getItem(keyOf(recipeId)) ?? "null"));
    return parsed.success && parsed.data.day === today() ? parsed.data : none();
  } catch {
    return none();
  }
}

export function saveAnswers(recipeId: string, answers: Answers): void {
  try {
    window.sessionStorage.setItem(keyOf(recipeId), JSON.stringify(answers));
  } catch {
    // As in `readAnswers`.
  }
}

/** Once cooking is stopped, cancelled or saved, the next time asks again. */
export function clearAnswers(recipeId: string): void {
  try {
    window.sessionStorage.removeItem(keyOf(recipeId));
  } catch {
    // As in `readAnswers`.
  }
}
