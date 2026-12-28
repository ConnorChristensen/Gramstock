// The template editor's state and what can be done to it, as pure functions (E12). As in the recipe editor, what is typed is kept
// as text, `readTemplate` turns it into what the API takes or into the list of what has to be put right, and nothing is guessed,
// clamped or silently dropped.
import { MAX_AMOUNT, type Measure } from "@gramstock/shared/amounts/shared";
import { newId, RecipeTemplatePartId, type FoodId } from "@gramstock/shared/ids";
import { normalizeText } from "@gramstock/shared/text";
import type { TemplatePartInput, TemplateView } from "@gramstock/recipes-contract/inputs";

export const MAX_NAME = 200;
export const MAX_PART_NAME = 100;
export const MAX_INSTRUCTIONS = 4000;
export const MAX_PARTS = 50;
export const MAX_CHOICES = 200;

export type PartKind = "category" | "one_food" | "several_foods";

/** A food a part may use. Only a part of several foods has an amount on each. */
export interface Choice {
  readonly foodId: FoodId;
  readonly amount: string;
}

export interface Part {
  readonly id: RecipeTemplatePartId;
  readonly kind: PartKind;
  /** The category the foods are ticked from; null for the other kinds, and until one is chosen. */
  readonly categoryId: FoodId | null;
  /** Typed for a part of several foods only; the others are called what their category or food is. */
  readonly name: string;
  /** How many go in one bowl, as typed: the fewest and the most. A part of one food has 1 as its maximum. */
  readonly min: string;
  readonly max: string;
  readonly amount: string;
  readonly instructions: string;
  /** For a category, the ticked foods and those added to them; for one food, that food. */
  readonly choices: readonly Choice[];
}

export interface TemplateDraft {
  readonly name: string;
  readonly parts: readonly Part[];
}

export function emptyTemplate(): TemplateDraft {
  return { name: "", parts: [] };
}

export function newPart(kind: PartKind): Part {
  return { id: newId(RecipeTemplatePartId), kind, categoryId: null, name: "", min: "1", max: "1", amount: "", instructions: "", choices: [] };
}

const amountText = (amount: number | null): string => (amount === null ? "" : String(amount));

export function draftOfTemplate(view: TemplateView): TemplateDraft {
  return {
    name: view.template.name,
    parts: view.parts.map((part) => ({
      id: part.id,
      kind: part.kind,
      categoryId: part.category_id,
      name: part.name ?? "",
      min: String(part.min_count),
      max: String(part.max_count),
      amount: amountText(part.amount_each),
      instructions: part.instructions ?? "",
      choices: part.choices.map((choice) => ({ foodId: choice.food_id, amount: amountText(choice.amount_each) })),
    })),
  };
}

export function addPart(draft: TemplateDraft, part: Part): TemplateDraft {
  return { ...draft, parts: [...draft.parts, part] };
}

export function removePart(draft: TemplateDraft, id: RecipeTemplatePartId): TemplateDraft {
  return { ...draft, parts: draft.parts.filter((part) => part.id !== id) };
}

/** Puts a part at `index`, counted without it. */
export function movePart(draft: TemplateDraft, id: RecipeTemplatePartId, index: number): TemplateDraft {
  const moved = draft.parts.find((part) => part.id === id);
  if (moved === undefined) {
    return draft;
  }
  const rest = draft.parts.filter((part) => part.id !== id);
  return { ...draft, parts: rest.toSpliced(Math.max(0, Math.min(index, rest.length)), 0, moved) };
}

export function setPart(draft: TemplateDraft, id: RecipeTemplatePartId, patch: Partial<Omit<Part, "id" | "kind">>): TemplateDraft {
  return { ...draft, parts: draft.parts.map((part) => (part.id === id ? { ...part, ...patch } : part)) };
}

function changePart(draft: TemplateDraft, id: RecipeTemplatePartId, change: (part: Part) => Part): TemplateDraft {
  return { ...draft, parts: draft.parts.map((part) => (part.id === id ? change(part) : part)) };
}

/** Allows a food in a part, once. In a part of one food it takes the place of the food there. */
export function addChoice(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId): TemplateDraft {
  return changePart(draft, id, (part) => {
    if (part.choices.some((choice) => choice.foodId === foodId)) {
      return part;
    }
    const added = { foodId, amount: "" };
    return { ...part, choices: part.kind === "one_food" ? [added] : [...part.choices, added] };
  });
}

export function removeChoice(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId): TemplateDraft {
  return changePart(draft, id, (part) => ({ ...part, choices: part.choices.filter((choice) => choice.foodId !== foodId) }));
}

export function toggleChoice(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId): TemplateDraft {
  const ticked = draft.parts.some((part) => part.id === id && part.choices.some((choice) => choice.foodId === foodId));
  return ticked ? removeChoice(draft, id, foodId) : addChoice(draft, id, foodId);
}

export function setChoiceAmount(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId, amount: string): TemplateDraft {
  return changePart(draft, id, (part) => ({ ...part, choices: part.choices.map((choice) => (choice.foodId === foodId ? { ...choice, amount } : choice)) }));
}

export function allTicked(part: Part, members: readonly FoodId[]): boolean {
  return members.length > 0 && members.every((member) => part.choices.some((choice) => choice.foodId === member));
}

/** Ticks every food of the part's category, or unticks them all if they all are. Foods added to them stay. */
export function tickAll(draft: TemplateDraft, id: RecipeTemplatePartId, members: readonly FoodId[]): TemplateDraft {
  return changePart(draft, id, (part) => {
    const added = part.choices.filter((choice) => !members.includes(choice.foodId));
    return { ...part, choices: allTicked(part, members) ? added : [...added, ...members.map((foodId) => ({ foodId, amount: "" }))] };
  });
}

/** The units of what a part allows, which its amount is labelled with: one, or both. */
export function unitsOf(measures: readonly Measure[]): "g" | "ml" | "mixed" {
  const ml = measures.includes("ml");
  if (ml && measures.includes("g")) {
    return "mixed";
  }
  return ml ? "ml" : "g";
}

export type TemplateProblem =
  | { readonly at: "name"; readonly code: "name_required" | "name_too_long" }
  | { readonly at: "template"; readonly code: "no_parts" }
  | { readonly at: "part"; readonly partId: RecipeTemplatePartId; readonly number: number; readonly code: "category_required" | "category_archived" | "food_required" | "part_name_required" | "part_name_too_long" | "min_invalid" | "max_invalid" | "min_above_max" | "amount_invalid" | "instructions_too_long" | "too_many_choices" }
  | { readonly at: "part"; readonly partId: RecipeTemplatePartId; readonly number: number; readonly code: "too_few_choices"; readonly count: number }
  | { readonly at: "part"; readonly partId: RecipeTemplatePartId; readonly number: number; readonly code: "choice_amount_invalid" | "food_archived"; readonly foodId: FoodId };

export type TemplateContents = { readonly name: string; readonly parts: TemplatePartInput[] };

export type ReadTemplate = { readonly ok: true; readonly value: TemplateContents } | { readonly ok: false; readonly problems: readonly TemplateProblem[] };

const clean = (text: string): string => normalizeText(text).trim();

/** A template's amount: a whole number above 0. */
function amountOf(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,10}$/u.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return value > 0 && value <= MAX_AMOUNT ? value : null;
}

export interface Counts {
  /** Null when the box holds no whole number in range. */
  readonly min: number | null;
  readonly max: number | null;
  readonly problem: "min_invalid" | "max_invalid" | "min_above_max" | null;
}

function countOf(text: string, least: number): number | null {
  const trimmed = text.trim();
  const value = /^\d{1,4}$/u.test(trimmed) ? Number(trimmed) : null;
  return value !== null && value >= least && value <= MAX_CHOICES ? value : null;
}

/** A part's minimum and maximum, and what is wrong with them by themselves. */
export function countsOf(part: Pick<Part, "min" | "max">): Counts {
  const min = countOf(part.min, 0);
  const max = countOf(part.max, 1);
  const problem = min === null ? "min_invalid" : max === null ? "max_invalid" : min > max ? "min_above_max" : null;
  return { min, max, problem };
}

/** `archived` are the foods that were deleted from the food list. */
export function readTemplate(draft: TemplateDraft, archived: ReadonlySet<FoodId>): ReadTemplate {
  const problems: TemplateProblem[] = [];
  const name = clean(draft.name);
  if (name === "") {
    problems.push({ at: "name", code: "name_required" });
  } else if (name.length > MAX_NAME) {
    problems.push({ at: "name", code: "name_too_long" });
  }
  if (draft.parts.length === 0) {
    problems.push({ at: "template", code: "no_parts" });
  }
  const parts: TemplatePartInput[] = [];
  for (const [index, part] of draft.parts.entries()) {
    const where = { at: "part", partId: part.id, number: index + 1 } as const;
    const before = problems.length;
    const partName = clean(part.name);
    if (part.kind === "several_foods" && partName === "") {
      problems.push({ ...where, code: "part_name_required" });
    } else if (part.kind === "several_foods" && partName.length > MAX_PART_NAME) {
      problems.push({ ...where, code: "part_name_too_long" });
    }
    const counts = countsOf(part);
    if (counts.problem !== null) {
      problems.push({ ...where, code: counts.problem });
    }
    if (part.kind === "category" && part.categoryId === null) {
      problems.push({ ...where, code: "category_required" });
    } else if (part.kind === "category" && part.categoryId !== null && archived.has(part.categoryId)) {
      problems.push({ ...where, code: "category_archived" });
    } else if (part.kind === "one_food" && part.choices.length === 0) {
      problems.push({ ...where, code: "food_required" });
    } else if (part.kind !== "one_food" && part.choices.length < Math.max(1, counts.min ?? 0)) {
      problems.push({ ...where, code: "too_few_choices", count: Math.max(1, counts.min ?? 0) });
    }
    if (part.choices.length > MAX_CHOICES) {
      problems.push({ ...where, code: "too_many_choices" });
    }
    for (const { foodId } of part.choices) {
      if (archived.has(foodId)) {
        problems.push({ ...where, code: "food_archived", foodId });
      }
    }
    const amount = part.kind === "several_foods" ? null : amountOf(part.amount);
    if (part.kind !== "several_foods" && amount === null) {
      problems.push({ ...where, code: "amount_invalid" });
    }
    const amounts: { food_id: FoodId; amount_each: number }[] = [];
    if (part.kind === "several_foods") {
      for (const choice of part.choices) {
        const own = amountOf(choice.amount);
        if (own === null) {
          problems.push({ ...where, code: "choice_amount_invalid", foodId: choice.foodId });
        } else {
          amounts.push({ food_id: choice.foodId, amount_each: own });
        }
      }
    }
    const instructions = clean(part.instructions);
    if (instructions.length > MAX_INSTRUCTIONS) {
      problems.push({ ...where, code: "instructions_too_long" });
    }
    const { min, max } = counts;
    if (problems.length > before || min === null || max === null) {
      continue;
    }
    const shared = { id: part.id, instructions: instructions === "" ? null : instructions };
    const [first] = part.choices;
    if (part.kind === "category" && part.categoryId !== null && amount !== null) {
      parts.push({ ...shared, kind: "category", category_id: part.categoryId, min_count: min, max_count: max, amount_each: amount, choices: part.choices.map((choice) => ({ food_id: choice.foodId })) });
    } else if (part.kind === "one_food" && first !== undefined && amount !== null) {
      parts.push({ ...shared, kind: "one_food", food_id: first.foodId, amount_each: amount, min_count: min === 0 ? 0 : 1 });
    } else if (part.kind === "several_foods") {
      parts.push({ ...shared, kind: "several_foods", name: partName, min_count: min, max_count: max, choices: amounts });
    }
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, value: { name, parts } };
}
