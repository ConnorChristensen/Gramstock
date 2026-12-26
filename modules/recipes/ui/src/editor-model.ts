// The recipe editor's state and what can be done to it, as pure functions so it is tested without a screen. Everything typed is
// kept as text; `readDraft` turns it into what the API takes, or into the list of what has to be put right. Nothing is guessed or
// clamped, and nothing that was entered is silently dropped.
import type { Measure } from "@gramstock/shared/amounts/shared";
import { FoodId, newId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { normalizeText } from "@gramstock/shared/text";
import type { RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { numberText } from "./format.ts";
import { isUsable } from "./usable.ts";

export const MAX_NAME = 200;
export const MAX_STEP_TEXT = 4000;
export const MAX_NOTE = 200;
export const MAX_STEPS = 200;
export const MAX_INGREDIENTS = 500;

/** A line's food: one in the food list, or a category to be made when the recipe is saved (B16). */
export type LineFood =
  | { readonly kind: "existing"; readonly id: FoodId }
  | { readonly kind: "new"; readonly id: FoodId; readonly name: string; readonly measure: Measure };

export interface Line {
  readonly id: RecipeIngredientId;
  readonly food: LineFood | null;
  readonly amount: string;
  readonly optional: boolean;
  readonly note: string;
}

export interface Step {
  readonly id: RecipeStepId;
  readonly text: string;
  readonly lines: readonly Line[];
}

export interface Draft {
  readonly name: string;
  readonly noCooking: boolean;
  readonly weight: string;
  readonly steps: readonly Step[];
}

export function newStep(): Step {
  return { id: newId(RecipeStepId), text: "", lines: [] };
}

export function newLine(): Line {
  return { id: newId(RecipeIngredientId), food: null, amount: "", optional: false, note: "" };
}

/** A step as it is added, with one empty line ready to type the first ingredient on. */
function startedStep(): Step {
  return { ...newStep(), lines: [newLine()] };
}

export function emptyDraft(): Draft {
  return { name: "", noCooking: false, weight: "", steps: [startedStep()] };
}

export function draftOf(view: RecipeViewWire, locale: string): Draft {
  return {
    name: view.recipe.name,
    noCooking: view.recipe.no_cooking,
    weight: numberText(view.recipe.finished_weight_g, locale),
    steps: view.steps.map((step) => ({
      id: step.id,
      text: step.text,
      lines: view.ingredients
        .filter(isUsable)
        .filter((row) => row.step_id === step.id)
        .map((row) => ({ id: row.id, food: { kind: "existing", id: row.food_id }, amount: numberText(row.amount, locale), optional: row.optional, note: row.note ?? "" })),
    })),
  };
}

export function addStep(draft: Draft): Draft {
  return { ...draft, steps: [...draft.steps, startedStep()] };
}

export function removeStep(draft: Draft, id: RecipeStepId): Draft {
  return { ...draft, steps: draft.steps.filter((step) => step.id !== id) };
}

/** Puts a step at `index`, counted without it. */
export function moveStep(draft: Draft, id: RecipeStepId, index: number): Draft {
  const moved = draft.steps.find((step) => step.id === id);
  if (moved === undefined) {
    return draft;
  }
  const rest = draft.steps.filter((step) => step.id !== id);
  return { ...draft, steps: rest.toSpliced(Math.max(0, Math.min(index, rest.length)), 0, moved) };
}

export function setStepText(draft: Draft, id: RecipeStepId, text: string): Draft {
  return { ...draft, steps: draft.steps.map((step) => (step.id === id ? { ...step, text } : step)) };
}

export function addLine(draft: Draft, stepId: RecipeStepId): Draft {
  return { ...draft, steps: draft.steps.map((step) => (step.id === stepId ? { ...step, lines: [...step.lines, newLine()] } : step)) };
}

export function removeLine(draft: Draft, id: RecipeIngredientId): Draft {
  return { ...draft, steps: draft.steps.map((step) => ({ ...step, lines: step.lines.filter((line) => line.id !== id) })) };
}

export function setLine(draft: Draft, id: RecipeIngredientId, patch: Partial<Omit<Line, "id">>): Draft {
  return { ...draft, steps: draft.steps.map((step) => ({ ...step, lines: step.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)) })) };
}

/** Puts a line into a step at `index`, counted without it. */
export function moveLine(draft: Draft, id: RecipeIngredientId, stepId: RecipeStepId, index: number): Draft {
  const moved = draft.steps.flatMap((step) => step.lines).find((line) => line.id === id);
  if (moved === undefined || !draft.steps.some((step) => step.id === stepId)) {
    return draft;
  }
  const without = removeLine(draft, id);
  return {
    ...without,
    steps: without.steps.map((step) => (step.id === stepId ? { ...step, lines: step.lines.toSpliced(Math.max(0, Math.min(index, step.lines.length)), 0, moved) } : step)),
  };
}

/** Where one press of the up or down button takes a line: within its step, then into the step before or after. Null at the ends. */
export function lineNeighbour(draft: Draft, id: RecipeIngredientId, by: -1 | 1): { readonly stepId: RecipeStepId; readonly index: number } | null {
  const at = draft.steps.findIndex((step) => step.lines.some((line) => line.id === id));
  const step = draft.steps[at];
  if (step === undefined) {
    return null;
  }
  const index = step.lines.findIndex((line) => line.id === id) + by;
  if (index >= 0 && index < step.lines.length) {
    return { stepId: step.id, index };
  }
  const next = draft.steps[at + by];
  return next === undefined ? null : { stepId: next.id, index: by === 1 ? 0 : next.lines.length };
}

/** The categories the recipe will make, each once. */
export function newFoods(draft: Draft): Extract<LineFood, { kind: "new" }>[] {
  const found = new Map<FoodId, Extract<LineFood, { kind: "new" }>>();
  for (const line of draft.steps.flatMap((step) => step.lines)) {
    if (line.food?.kind === "new") {
      found.set(line.food.id, line.food);
    }
  }
  return [...found.values()];
}

export function newFood(name: string): LineFood {
  return { kind: "new", id: newId(FoodId), name: normalizeText(name).trim(), measure: "g" };
}

/** Every line of one new category is measured the same way. */
export function setNewMeasure(draft: Draft, id: FoodId, measure: Measure): Draft {
  return {
    ...draft,
    steps: draft.steps.map((step) => ({
      ...step,
      lines: step.lines.map((line) => (line.food?.kind === "new" && line.food.id === id ? { ...line, food: { ...line.food, measure } } : line)),
    })),
  };
}

export type ProblemCode =
  | "name_required"
  | "name_too_long"
  | "weight_invalid"
  | "no_steps"
  | "too_many_steps"
  | "too_many_ingredients"
  | "text_required"
  | "text_too_long"
  | "food_required"
  | "food_archived"
  | "amount_required"
  | "amount_invalid"
  | "note_too_long";

export type Problem =
  | { readonly at: "name" | "weight" | "recipe"; readonly code: ProblemCode }
  | { readonly at: "step"; readonly step: number; readonly stepId: RecipeStepId; readonly code: ProblemCode }
  | { readonly at: "line"; readonly step: number; readonly line: number; readonly lineId: RecipeIngredientId; readonly food: FoodId | null; readonly code: ProblemCode };

export interface Contents {
  readonly name: string;
  readonly no_cooking: boolean;
  readonly finished_weight_g: number | null;
  readonly steps: { id: RecipeStepId; text: string }[];
  readonly ingredients: { id: RecipeIngredientId; step_id: RecipeStepId; food_id: FoodId; amount: number; optional: boolean; note: string | null }[];
}

export type Read = { readonly ok: true; readonly value: Contents } | { readonly ok: false; readonly problems: readonly Problem[] };

const clean = (text: string): string => normalizeText(text).trim();

/** A line nothing was entered on. It stands for no ingredient, since a step may have none (E1). */
const isBlank = (line: Line): boolean => line.food === null && line.amount.trim() === "" && !line.optional && clean(line.note) === "";

/** A typed amount: up to 3 decimals, either decimal separator, above 0. */
function amountOf(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed.replace(",", "."));
  return value > 0 ? value : null;
}

/** `archived` are the foods that were deleted from the food list. */
export function readDraft(draft: Draft, archived: ReadonlySet<FoodId>): Read {
  const problems: Problem[] = [];
  const name = clean(draft.name);
  if (name === "") {
    problems.push({ at: "name", code: "name_required" });
  } else if (name.length > MAX_NAME) {
    problems.push({ at: "name", code: "name_too_long" });
  }
  // A "no cooking" recipe's weight is the sum of its ingredients, so what was typed is not sent (E3).
  const typedWeight = draft.noCooking ? "" : draft.weight.trim();
  const weight = typedWeight === "" ? null : amountOf(typedWeight);
  if (typedWeight !== "" && weight === null) {
    problems.push({ at: "weight", code: "weight_invalid" });
  }
  if (draft.steps.length === 0) {
    problems.push({ at: "recipe", code: "no_steps" });
  } else if (draft.steps.length > MAX_STEPS) {
    problems.push({ at: "recipe", code: "too_many_steps" });
  }
  const steps: Contents["steps"] = [];
  const ingredients: Contents["ingredients"] = [];
  let lines = 0;
  for (const [stepIndex, step] of draft.steps.entries()) {
    const number = stepIndex + 1;
    const text = clean(step.text);
    if (text === "") {
      problems.push({ at: "step", step: number, stepId: step.id, code: "text_required" });
    } else if (text.length > MAX_STEP_TEXT) {
      problems.push({ at: "step", step: number, stepId: step.id, code: "text_too_long" });
    }
    steps.push({ id: step.id, text });
    for (const [lineIndex, line] of step.lines.entries()) {
      if (isBlank(line)) {
        continue;
      }
      lines += 1;
      const problem = (code: ProblemCode) => {
        problems.push({ at: "line", step: number, line: lineIndex + 1, lineId: line.id, food: line.food?.id ?? null, code });
      };
      if (line.food === null) {
        problem("food_required");
      } else if (line.food.kind === "existing" && archived.has(line.food.id)) {
        problem("food_archived");
      }
      const amount = amountOf(line.amount);
      if (line.amount.trim() === "") {
        problem("amount_required");
      } else if (amount === null) {
        problem("amount_invalid");
      }
      const note = clean(line.note);
      if (note.length > MAX_NOTE) {
        problem("note_too_long");
      }
      if (line.food !== null && amount !== null) {
        ingredients.push({ id: line.id, step_id: step.id, food_id: line.food.id, amount, optional: line.optional, note: note === "" ? null : note });
      }
    }
  }
  if (lines > MAX_INGREDIENTS) {
    problems.push({ at: "recipe", code: "too_many_ingredients" });
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, value: { name, no_cooking: draft.noCooking, finished_weight_g: weight, steps, ingredients } };
}
