// The recipe editor's state and what can be done to it, as pure functions so it is tested without a screen. Everything typed is
// kept as text; `readDraft` turns it into what the API takes, or into the list of what has to be put right. Nothing is guessed or
// clamped, and nothing that was entered is silently dropped.
import type { Measure } from "@gramstock/shared/amounts/shared";
import { FoodId, newId, RecipeIngredientId, RecipeStepId } from "@gramstock/shared/ids";
import { foldedWords, normalizeText } from "@gramstock/shared/text";
import type { RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { numberText } from "./format.ts";
import { MAX_TIMER_SECONDS, type OriginalUnit, type RecipeType } from "@gramstock/recipes-contract/records";
import type { ImportedRecipe } from "./imported.ts";

export const MAX_NAME = 200;
export const MAX_STEP_TEXT = 4000;
export const MAX_NOTE = 200;
export const MAX_TIMER_NAME = 100;
const SECONDS_IN = { s: 1, min: 60, h: 3600 } as const;
export type TimeUnit = keyof typeof SECONDS_IN;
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
  /** E9a: the pasted line it came from; null for one added here. */
  readonly original: string | null;
  /** The metric amount that line states, while the line waits for its food. */
  readonly stated: { readonly amount: number; readonly measure: Measure } | null;
  /** K7: the number and unit of the line AI converted. */
  readonly measured?: { readonly amount: number; readonly unit: OriginalUnit } | null;
}

/** A step's timer as typed. `key` tells them apart on the screen only; `fresh` is one added just now. */
export interface TimerDraft {
  readonly key: string;
  readonly name: string;
  readonly length: string;
  readonly unit: TimeUnit;
  readonly fresh?: boolean;
}

export interface Step {
  readonly id: RecipeStepId;
  readonly text: string;
  /** E9a: the pasted paragraph it came from. */
  readonly original: string | null;
  readonly lines: readonly Line[];
  readonly timers: readonly TimerDraft[];
}

export interface Draft {
  readonly name: string;
  /** E1: null until one is chosen. */
  readonly type: RecipeType | null;
  readonly noCooking: boolean;
  readonly weight: string;
  readonly steps: readonly Step[];
}

export function newStep(): Step {
  return { id: newId(RecipeStepId), text: "", original: null, lines: [], timers: [] };
}

export function newLine(): Line {
  return { id: newId(RecipeIngredientId), food: null, amount: "", optional: false, note: "", original: null, stated: null };
}

/** A step as it is added, with one empty line ready to type the first ingredient on. */
function startedStep(): Step {
  return { ...newStep(), lines: [newLine()] };
}

/** A length in the largest unit that gives a whole number. */
function typedTime(seconds: number, locale: string): { length: string; unit: TimeUnit } {
  const unit: TimeUnit = seconds % 3600 === 0 ? "h" : seconds % 60 === 0 ? "min" : "s";
  return { length: numberText(seconds / SECONDS_IN[unit], locale), unit };
}

export function emptyDraft(): Draft {
  return { name: "", type: null, noCooking: false, weight: "", steps: [startedStep()] };
}

export function draftOf(view: RecipeViewWire, locale: string): Draft {
  return {
    name: view.recipe.name,
    type: view.recipe.type,
    noCooking: view.recipe.no_cooking,
    weight: numberText(view.recipe.finished_weight_g, locale),
    steps: view.steps.map((step) => ({
      id: step.id,
      text: step.text,
      original: step.original_text,
      timers: step.timers.map((timer, index) => ({ key: `${step.id}.${String(index)}`, name: timer.name, ...typedTime(timer.seconds, locale) })),
      lines: view.ingredients
        .filter((row) => row.step_id === step.id)
        .map((row) => ({
          id: row.id,
          food: row.food_id === null ? null : { kind: "existing", id: row.food_id },
          amount: numberText(row.amount, locale),
          optional: row.optional,
          note: row.note ?? "",
          original: row.original_text,
          stated: view.stated.find((stated) => stated.ingredient_id === row.id) ?? null,
        })),
    })),
  };
}

/** K7: the form filled in with what AI read. Lines of one new category name the same food to be made. */
export function draftOfImport(recipe: ImportedRecipe, locale: string): Draft {
  const made = new Map<string, LineFood>();
  const foodOf = (food: ImportedRecipe["ingredients"][number]["food"]): LineFood => {
    if (food.kind === "existing") {
      return { kind: "existing", id: food.food_id };
    }
    const found = made.get(food.name) ?? { kind: "new", id: newId(FoodId), name: food.name, measure: food.measure };
    made.set(food.name, found);
    return found;
  };
  return {
    name: recipe.name,
    type: recipe.type,
    noCooking: recipe.no_cooking,
    weight: numberText(recipe.finished_weight_g, locale),
    steps: recipe.steps.map((step, index) => ({
      id: newId(RecipeStepId),
      text: step.text,
      original: step.original ?? step.text,
      timers: [],
      lines: recipe.ingredients
        .filter((row) => row.step === index)
        .map((row) => ({
          id: newId(RecipeIngredientId),
          food: foodOf(row.food),
          amount: numberText(row.amount, locale),
          optional: row.optional,
          note: row.note ?? "",
          original: row.original,
          stated: null,
          measured: row.original_amount === null || row.original_unit === null ? null : { amount: row.original_amount, unit: row.original_unit },
        })),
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

export function setStepTimers(draft: Draft, id: RecipeStepId, timers: readonly TimerDraft[]): Draft {
  return { ...draft, steps: draft.steps.map((step) => (step.id === id ? { ...step, timers } : step)) };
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

/** E9a: a pasted line of an unconverted recipe that lacks its food or its amount. It can be saved as it is. */
export function isUnfinished(line: Line): boolean {
  return line.original !== null && (line.food === null || line.amount.trim() === "");
}

/** Choosing a food fills in the amount its pasted line states, if that is in the food's measure and nothing is typed. */
export function chooseFood(line: Line, food: LineFood | null, measure: Measure | undefined, locale: string): Partial<Omit<Line, "id">> {
  const { stated } = line;
  return line.amount.trim() === "" && food !== null && stated !== null && stated.measure === measure ? { food, amount: numberText(stated.amount, locale) } : { food };
}

/** Whether a pasted line has every word of a food's name in it, a simple plural included: such foods are offered first. */
export function mayMean(original: string, foodName: string): boolean {
  const words = foldedWords(original);
  const plural = (word: string, of: string) => word === `${of}s` || word === `${of}es` || word === `${of}en` || (of.endsWith("y") && word === `${of.slice(0, -1)}ies`);
  const wanted = foldedWords(foodName);
  return wanted.length > 0 && wanted.every((name) => words.some((word) => word === name || plural(word, name) || plural(name, word)));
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
  | "type_required"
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
  | "note_too_long"
  | "timer_name_and_time"
  | "timer_name_required"
  | "timer_name_too_long"
  | "timer_time_invalid"
  | "timer_time_too_long";

export type Problem =
  | { readonly at: "name" | "type" | "weight" | "recipe"; readonly code: ProblemCode }
  | { readonly at: "step"; readonly step: number; readonly stepId: RecipeStepId; readonly code: ProblemCode }
  | { readonly at: "timer"; readonly step: number; readonly stepId: RecipeStepId; readonly key: string; readonly code: ProblemCode }
  | { readonly at: "line"; readonly step: number; readonly line: number; readonly lineId: RecipeIngredientId; readonly food: FoodId | null; readonly code: ProblemCode };

export interface Contents {
  readonly name: string;
  readonly type: RecipeType;
  readonly no_cooking: boolean;
  readonly finished_weight_g: number | null;
  readonly steps: { id: RecipeStepId; text: string; timers: { name: string; seconds: number }[] }[];
  readonly ingredients: { id: RecipeIngredientId; step_id: RecipeStepId; food_id: FoodId | null; amount: number | null; optional: boolean; note: string | null }[];
}

export type Read = { readonly ok: true; readonly value: Contents } | { readonly ok: false; readonly problems: readonly Problem[] };

const clean = (text: string): string => normalizeText(text).trim();

/** A line nothing was entered on. It stands for no ingredient, since a step may have none (E1). */
const isBlank = (line: Line): boolean => line.original === null && line.food === null && line.amount.trim() === "" && !line.optional && clean(line.note) === "";

/** A typed amount: up to 3 decimals, either decimal separator, above 0. */
function amountOf(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,9}([.,]\d{1,3})?$/u.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed.replace(",", "."));
  return value > 0 ? value : null;
}

/**
 * `archived` are the foods that were deleted from the food list. In an `unconverted` recipe (E9a) a pasted line may
 * be left unfinished, and while one is, no finished weight is sent.
 */
export function readDraft(draft: Draft, archived: ReadonlySet<FoodId>, unconverted = false): Read {
  const waiting = unconverted && draft.steps.some((step) => step.lines.some(isUnfinished));
  const problems: Problem[] = [];
  const name = clean(draft.name);
  if (name === "") {
    problems.push({ at: "name", code: "name_required" });
  } else if (name.length > MAX_NAME) {
    problems.push({ at: "name", code: "name_too_long" });
  }
  if (draft.type === null) {
    problems.push({ at: "type", code: "type_required" });
  }
  // A "no cooking" recipe's weight is the sum of its ingredients, so what was typed is not sent (E3).
  const typedWeight = draft.noCooking || waiting ? "" : draft.weight.trim();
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
    const timers: Contents["steps"][number]["timers"] = [];
    for (const timer of step.timers) {
      const timerName = clean(timer.name);
      const length = amountOf(timer.length);
      const seconds = length === null ? 0 : Math.round(length * SECONDS_IN[timer.unit]);
      const problem = (code: ProblemCode) => { problems.push({ at: "timer", step: number, stepId: step.id, key: timer.key, code }); };
      if (timerName === "") {
        problem(seconds < 1 ? "timer_name_and_time" : "timer_name_required");
      } else if (timerName.length > MAX_TIMER_NAME) {
        problem("timer_name_too_long");
      } else if (seconds < 1) {
        problem("timer_time_invalid");
      }
      if (seconds > MAX_TIMER_SECONDS) {
        problem("timer_time_too_long");
      }
      timers.push({ name: timerName, seconds });
    }
    steps.push({ id: step.id, text, timers });
    for (const [lineIndex, line] of step.lines.entries()) {
      if (isBlank(line)) {
        continue;
      }
      lines += 1;
      const problem = (code: ProblemCode) => {
        problems.push({ at: "line", step: number, line: lineIndex + 1, lineId: line.id, food: line.food?.id ?? null, code });
      };
      const mayWait = unconverted && line.original !== null;
      // An amount is in its food's unit, so one typed needs the food chosen.
      if (line.food === null && (!mayWait || line.amount.trim() !== "")) {
        problem("food_required");
      } else if (line.food?.kind === "existing" && archived.has(line.food.id)) {
        problem("food_archived");
      }
      const amount = amountOf(line.amount);
      if (line.amount.trim() === "") {
        if (!mayWait) {
          problem("amount_required");
        }
      } else if (amount === null) {
        problem("amount_invalid");
      }
      const note = clean(line.note);
      if (note.length > MAX_NOTE) {
        problem("note_too_long");
      }
      if (mayWait || (line.food !== null && amount !== null)) {
        ingredients.push({ id: line.id, step_id: step.id, food_id: line.food?.id ?? null, amount, optional: line.optional, note: note === "" ? null : note });
      }
    }
  }
  if (lines > MAX_INGREDIENTS) {
    problems.push({ at: "recipe", code: "too_many_ingredients" });
  }
  return problems.length > 0 || draft.type === null ? { ok: false, problems } : { ok: true, value: { name, type: draft.type, no_cooking: draft.noCooking, finished_weight_g: weight, steps, ingredients } };
}
