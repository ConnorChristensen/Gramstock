// E9a: foods suggested for the pasted lines of a recipe that have none, as pure functions on the editor's draft. A
// suggestion fills an ordinary food box and is nothing more until the recipe is saved.
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, RecipeIngredientId } from "@gramstock/shared/ids";
import { chooseFood, setLine, type Draft, type Line } from "./editor-model.ts";

/** What was offered for one line: the food, and the amount that choosing it filled in. */
export interface Offer {
  readonly food: FoodId;
  readonly filled: string | null;
}

/** A pasted line that has no food. */
export interface Waiting {
  readonly id: RecipeIngredientId;
  readonly text: string;
}

const linesOf = (draft: Draft): Line[] => draft.steps.flatMap((step) => step.lines);

export function waitingForFood(draft: Draft): Waiting[] {
  return linesOf(draft).flatMap((line) => (line.original === null || line.food !== null ? [] : [{ id: line.id, text: line.original }]));
}

/**
 * Puts the suggested foods on their lines. A line that was removed, or that has been given a food since it was asked
 * about, is left alone. `measureOf` gives a food's measure, or undefined for a food that can't be chosen here.
 */
export function applySuggestions(draft: Draft, found: ReadonlyMap<RecipeIngredientId, FoodId>, measureOf: (food: FoodId) => Measure | undefined, locale: string): { draft: Draft; offers: Map<RecipeIngredientId, Offer> } {
  const offers = new Map<RecipeIngredientId, Offer>();
  let next = draft;
  for (const line of linesOf(draft)) {
    const food = found.get(line.id);
    const measure = food === undefined ? undefined : measureOf(food);
    if (food === undefined || measure === undefined || line.food !== null) {
      continue;
    }
    const patch = chooseFood(line, { kind: "existing", id: food }, measure, locale);
    offers.set(line.id, { food, filled: patch.amount ?? null });
    next = setLine(next, line.id, patch);
  }
  return { draft: next, offers };
}

/** Whether the line still has the food that was suggested for it. */
export function isSuggested(line: Line, offers: ReadonlyMap<RecipeIngredientId, Offer>): boolean {
  return line.food !== null && offers.get(line.id)?.food === line.food.id;
}

/** Empties the suggested boxes that haven't been changed, and the amount one filled in if that is unchanged too. */
export function clearSuggestions(draft: Draft, offers: ReadonlyMap<RecipeIngredientId, Offer>): Draft {
  return linesOf(draft)
    .filter((line) => isSuggested(line, offers))
    .reduce((next, line) => setLine(next, line.id, { food: null, amount: line.amount === offers.get(line.id)?.filled ? "" : line.amount }), draft);
}
