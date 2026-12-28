// The template editor's state and what can be done to it, as pure functions (E12): groups (a template's parts), their rows of
// categories, products and recipes, the ticks inside a category, what a search offers and what is still to be put right. As in
// the recipe editor, what is typed is kept as text, and nothing is guessed, clamped or silently dropped.
import { MAX_AMOUNT, type Measure } from "@gramstock/shared/amounts/shared";
import { newId, RecipeTemplatePartId, type FoodId } from "@gramstock/shared/ids";
import { exactFirst, foldText, normalizeText } from "@gramstock/shared/text";
import type { TemplatePartInput, TemplateView } from "@gramstock/recipes-contract/inputs";
import type { RecipeType } from "@gramstock/recipes-contract/records";

export const MAX_NAME = 200;
export const MAX_PART_NAME = 100;
export const MAX_INSTRUCTIONS = 4000;
export const MAX_PARTS = 50;
/** The most rows, and the most allowed foods, of one group. */
export const MAX_CHOICES = 200;
/** The most search results listed at once: past it, the person types more. */
export const MOST_HITS = 7;

export interface PantryFood {
  readonly id: FoodId;
  /** A recipe's dish is a product; the editor says it is a recipe. */
  readonly kind: "product" | "category" | "recipe";
  readonly name: string;
  /** As shown, in the person's pattern. */
  readonly label: string;
  readonly measure: Measure;
  readonly archived: boolean;
}

/** The foods the editor knows, and what is directly inside each category. */
export interface Pantry {
  readonly foods: ReadonlyMap<FoodId, PantryFood>;
  readonly members: ReadonlyMap<FoodId, readonly FoodId[]>;
}

/** Members are ordered by label, as every list of them is shown. */
export function pantryOf(foods: readonly PantryFood[], memberships: readonly { category_id: FoodId; member_id: FoodId }[], locale: string): Pantry {
  const byId = new Map(foods.map((food) => [food.id, food]));
  const byName = new Intl.Collator(locale);
  const members = new Map<FoodId, FoodId[]>();
  for (const { category_id, member_id } of memberships) {
    const member = byId.get(member_id);
    if (member !== undefined && !member.archived) {
      members.set(category_id, [...(members.get(category_id) ?? []), member_id]);
    }
  }
  for (const list of members.values()) {
    list.sort((a, b) => byName.compare(byId.get(a)?.label ?? "", byId.get(b)?.label ?? ""));
  }
  return { foods: byId, members };
}

/** Everything inside a category, at any depth. */
export function insideOf(pantry: Pantry, category: FoodId): ReadonlySet<FoodId> {
  const found = new Set<FoodId>();
  const visit = (id: FoodId): void => {
    for (const member of pantry.members.get(id) ?? []) {
      if (!found.has(member)) {
        found.add(member);
        visit(member);
      }
    }
  };
  visit(category);
  return found;
}

export interface Tree {
  /** The categories inside that hold categories themselves: each heads what is directly inside it. */
  readonly headings: readonly { id: FoodId; members: readonly FoodId[] }[];
  /** What is directly inside and heads nothing. */
  readonly loose: readonly FoodId[];
  /** Every food that can be ticked, each once. */
  readonly all: readonly FoodId[];
}

/** What can be ticked in a food, or null for one without ticks: a product, or a category holding nothing but products. */
export function treeOf(pantry: Pantry, food: FoodId): Tree | null {
  const holdsCategories = (id: FoodId) => (pantry.members.get(id) ?? []).some((member) => pantry.foods.get(member)?.kind === "category");
  if (!holdsCategories(food)) {
    return null;
  }
  const members = pantry.members.get(food) ?? [];
  const headings = members.filter(holdsCategories).map((id) => ({ id, members: pantry.members.get(id) ?? [] }));
  const loose = members.filter((id) => !holdsCategories(id));
  return { headings, loose, all: [...new Set([...headings.flatMap((heading) => heading.members), ...loose])] };
}

/** A category, product or recipe in a group. */
export interface Row {
  readonly foodId: FoodId;
  readonly amount: string;
  /** The foods ticked inside it; none for a row without ticks. */
  readonly ticked: readonly FoodId[];
}

export interface Part {
  readonly id: RecipeTemplatePartId;
  readonly name: string;
  /** How many go in one bowl, as typed: the fewest, empty for 0, and the most, null when it has no maximum. */
  readonly min: string;
  readonly max: string | null;
  readonly instructions: string;
  readonly rows: readonly Row[];
  /** A new group nothing has been put in or named: it isn't called wrong yet. */
  readonly fresh: boolean;
}

export interface TemplateDraft {
  readonly name: string;
  /** E1: null until one is chosen. */
  readonly type: RecipeType | null;
  readonly parts: readonly Part[];
}

export function newPart(): Part {
  return { id: newId(RecipeTemplatePartId), name: "", min: "0", max: null, instructions: "", rows: [], fresh: true };
}

export function newTemplate(): TemplateDraft {
  return { name: "", type: null, parts: [newPart()] };
}

/** Whether a row has ticks to show: a category with categories inside, or one still holding ticks from when it had. */
export function isFoldable(pantry: Pantry, row: Row): boolean {
  return row.ticked.length > 0 || treeOf(pantry, row.foodId) !== null;
}

/** The foods a row allows: its ticks, or its own food where it has none to tick. */
export function allowedOf(pantry: Pantry, row: Row): readonly FoodId[] {
  return isFoldable(pantry, row) ? row.ticked : [row.foodId];
}

export function allowedIn(pantry: Pantry, part: Part): readonly FoodId[] {
  return [...new Set(part.rows.flatMap((row) => allowedOf(pantry, row)))];
}

/** A food's name as a group's, cut between characters where it is too long. */
function shortName(text: string): string {
  let name = "";
  for (const character of text) {
    if (name.length + character.length > MAX_PART_NAME) {
      break;
    }
    name += character;
  }
  return name.trim();
}

/** A part saved before every part had a name takes its first food's; a category saved without ticks has all of them. */
export function draftOfTemplate(view: TemplateView, pantry: Pantry): TemplateDraft {
  return {
    name: view.template.name,
    type: view.template.type,
    parts: view.parts.map((part) => ({
      id: part.id,
      name: part.name ?? shortName(part.rows.slice(0, 1).map((row) => pantry.foods.get(row.food_id)?.name ?? "").join("")),
      min: String(part.min_count),
      max: part.max_count === null ? null : String(part.max_count),
      instructions: part.instructions ?? "",
      rows: part.rows.map((row) => ({ foodId: row.food_id, amount: String(row.amount_each), ticked: row.ticked.length > 0 ? row.ticked : (treeOf(pantry, row.food_id)?.all ?? []) })),
      fresh: false,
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

function changePart(draft: TemplateDraft, id: RecipeTemplatePartId, change: (part: Part) => Part): TemplateDraft {
  return { ...draft, parts: draft.parts.map((part) => (part.id === id ? change(part) : part)) };
}

export function setPart(draft: TemplateDraft, id: RecipeTemplatePartId, patch: Partial<Pick<Part, "name" | "min" | "max" | "instructions">>): TemplateDraft {
  return changePart(draft, id, (part) => ({ ...part, ...patch, fresh: part.fresh && patch.name === undefined }));
}

/**
 * Adds a row, with everything inside it ticked and the amount of the row above it. The first one names a group that has
 * no name.
 */
export function addRow(draft: TemplateDraft, id: RecipeTemplatePartId, pantry: Pantry, foodId: FoodId): TemplateDraft {
  return changePart(draft, id, (part) => {
    if (part.rows.some((row) => row.foodId === foodId)) {
      return part;
    }
    const row = { foodId, amount: part.rows.at(-1)?.amount ?? "", ticked: treeOf(pantry, foodId)?.all ?? [] };
    return { ...part, name: part.name.trim() === "" ? shortName(pantry.foods.get(foodId)?.name ?? "") : part.name, rows: [...part.rows, row], fresh: false };
  });
}

export function removeRow(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId): TemplateDraft {
  return changePart(draft, id, (part) => ({ ...part, rows: part.rows.filter((row) => row.foodId !== foodId) }));
}

function changeRow(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId, change: (row: Row) => Row): TemplateDraft {
  return changePart(draft, id, (part) => ({ ...part, rows: part.rows.map((row) => (row.foodId === foodId ? change(row) : row)) }));
}

export function setRowAmount(draft: TemplateDraft, id: RecipeTemplatePartId, foodId: FoodId, amount: string): TemplateDraft {
  return changeRow(draft, id, foodId, (row) => ({ ...row, amount }));
}

/** Ticks or unticks these foods of a row. */
export function setTicks(draft: TemplateDraft, id: RecipeTemplatePartId, rowId: FoodId, foods: readonly FoodId[], on: boolean): TemplateDraft {
  return changeRow(draft, id, rowId, (row) => {
    const rest = row.ticked.filter((food) => !foods.includes(food));
    return { ...row, ticked: on ? [...rest, ...foods] : rest };
  });
}

/** What picking a search result would do. */
export type HitAction =
  /** `foods` is how many can be ticked in it, or null for one without ticks. */
  | { readonly kind: "add"; readonly foods: number | null }
  | { readonly kind: "added" }
  /** Already allowed through this row. */
  | { readonly kind: "in"; readonly row: FoodId }
  | { readonly kind: "tick"; readonly row: FoodId; readonly foods: readonly FoodId[] };

export interface Hit {
  readonly food: PantryFood;
  readonly action: HitAction;
}

function actionFor(pantry: Pantry, part: Part, food: PantryFood): HitAction {
  if (part.rows.some((row) => row.foodId === food.id)) {
    return { kind: "added" };
  }
  const allowing = part.rows.find((row) => allowedOf(pantry, row).includes(food.id));
  if (allowing !== undefined) {
    return { kind: "in", row: allowing.foodId };
  }
  for (const row of part.rows) {
    const tree = treeOf(pantry, row.foodId);
    const heading = tree?.headings.find((other) => other.id === food.id);
    const offered = heading?.members ?? (tree?.all.includes(food.id) === true ? [food.id] : null);
    if (offered !== null) {
      const unticked = offered.filter((id) => !row.ticked.includes(id));
      return unticked.length === 0 ? { kind: "in", row: row.foodId } : { kind: "tick", row: row.foodId, foods: unticked };
    }
  }
  // A product can't be allowed twice: it may already come in through a category.
  const around = food.kind === "category" ? undefined : part.rows.find((row) => allowedOf(pantry, row).some((id) => insideOf(pantry, id).has(food.id)));
  return around === undefined ? { kind: "add", foods: treeOf(pantry, food.id)?.all.length ?? null } : { kind: "in", row: around.foodId };
}

/** What a group's search finds: exact matches first, then categories with more to tick, then by name. */
export function search(pantry: Pantry, part: Part, text: string, locale: string): Hit[] {
  const name = normalizeText(text).trim();
  const wanted = foldText(name);
  if (wanted === "") {
    return [];
  }
  const byName = new Intl.Collator(locale);
  const size = (food: PantryFood) => treeOf(pantry, food.id)?.all.length ?? 0;
  const matches = [...pantry.foods.values()]
    .filter((food) => !food.archived && foldText(food.label).includes(wanted))
    .sort((a, b) => size(b) - size(a) || byName.compare(a.label, b.label));
  return exactFirst(matches, name, (food) => [food.label, food.name])
    .slice(0, MOST_HITS)
    .map((food) => ({ food, action: actionFor(pantry, part, food) }));
}

/** The units of what is allowed, which an amount is labelled with: one, or both. */
export function unitsOf(measures: readonly Measure[]): "g" | "ml" | "mixed" {
  const ml = measures.includes("ml");
  if (ml && measures.includes("g")) {
    return "mixed";
  }
  return ml ? "ml" : "g";
}

/** The units of a row. One with nothing allowed goes by its own food's. */
export function rowUnits(pantry: Pantry, row: Row): "g" | "ml" | "mixed" {
  const measures = allowedOf(pantry, row).flatMap((id) => pantry.foods.get(id)?.measure ?? []);
  return unitsOf(measures.length > 0 ? measures : [pantry.foods.get(row.foodId)?.measure ?? "g"]);
}

type PartProblem =
  | { readonly code: "no_rows" | "part_name_required" | "part_name_too_long" | "min_invalid" | "max_invalid" | "min_above_max" | "too_many_choices" | "instructions_too_long" }
  | { readonly code: "nothing_ticked" | "food_archived" | "food_twice" | "amount_invalid"; readonly foodId: FoodId }
  | { readonly code: "food_moved"; readonly foodId: FoodId; readonly categoryId: FoodId }
  | { readonly code: "too_few_choices"; readonly min: number; readonly count: number };

export type TemplateProblem =
  | { readonly at: "name"; readonly code: "name_required" | "name_too_long" }
  | { readonly at: "type"; readonly code: "type_required" }
  | { readonly at: "template"; readonly code: "no_parts" }
  | ({ readonly at: "part"; readonly partId: RecipeTemplatePartId } & PartProblem);

export type TemplateContents = { readonly name: string; readonly type: RecipeType; readonly parts: TemplatePartInput[] };

export interface ReadTemplate {
  /** What the API takes, or null while there are problems or a new group. */
  readonly value: TemplateContents | null;
  /** One for each group that has something to put right, and the template's own. */
  readonly problems: readonly TemplateProblem[];
  /** A new group is still empty. */
  readonly waiting: boolean;
}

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
  /** Infinity when there is no maximum. */
  readonly max: number | null;
  readonly problem: "min_invalid" | "max_invalid" | "min_above_max" | null;
}

function countOf(text: string, least: number): number | null {
  const trimmed = text.trim();
  const value = /^\d{1,4}$/u.test(trimmed) ? Number(trimmed) : null;
  return value !== null && value >= least && value <= MAX_CHOICES ? value : null;
}

/** A group's minimum and maximum, and what is wrong with them by themselves. */
export function countsOf(part: Pick<Part, "min" | "max">): Counts {
  const min = part.min.trim() === "" ? 0 : countOf(part.min, 0);
  const max = part.max === null || part.max.trim() === "" ? Infinity : countOf(part.max, 1);
  const problem = min === null ? "min_invalid" : max === null ? "max_invalid" : min > max ? "min_above_max" : null;
  return { min, max, problem };
}

/** The first food allowed twice: by two rows, or as a product inside an allowed category. */
function twiceIn(pantry: Pantry, part: Part): FoodId | undefined {
  const allowed = part.rows.flatMap((row) => allowedOf(pantry, row));
  const covered = new Set(allowed.flatMap((id) => [...insideOf(pantry, id)]));
  return allowed.find((id, at) => allowed.indexOf(id) !== at || (pantry.foods.get(id)?.kind !== "category" && covered.has(id)));
}

/** The first thing to put right in a group, in the order a person would. */
function problemIn(pantry: Pantry, part: Part): PartProblem | null {
  if (part.rows.length === 0) {
    return { code: "no_rows" };
  }
  const name = clean(part.name);
  if (name === "" || name.length > MAX_PART_NAME) {
    return { code: name === "" ? "part_name_required" : "part_name_too_long" };
  }
  const isArchived = (id: FoodId) => pantry.foods.get(id)?.archived === true;
  for (const row of part.rows) {
    const deleted = [row.foodId, ...row.ticked].find(isArchived);
    if (deleted !== undefined) {
      return { code: "food_archived", foodId: deleted };
    }
    const inside = insideOf(pantry, row.foodId);
    const moved = row.ticked.find((id) => !inside.has(id));
    if (moved !== undefined) {
      return { code: "food_moved", foodId: moved, categoryId: row.foodId };
    }
    if (allowedOf(pantry, row).length === 0) {
      return { code: "nothing_ticked", foodId: row.foodId };
    }
  }
  const twice = twiceIn(pantry, part);
  if (twice !== undefined) {
    return { code: "food_twice", foodId: twice };
  }
  const odd = part.rows.find((row) => amountOf(row.amount) === null);
  if (odd !== undefined) {
    return { code: "amount_invalid", foodId: odd.foodId };
  }
  const { min, problem } = countsOf(part);
  if (problem !== null) {
    return { code: problem };
  }
  const count = allowedIn(pantry, part).length;
  if (min !== null && min > count) {
    return { code: "too_few_choices", min, count };
  }
  if (part.rows.length > MAX_CHOICES || count > MAX_CHOICES) {
    return { code: "too_many_choices" };
  }
  return clean(part.instructions).length > MAX_INSTRUCTIONS ? { code: "instructions_too_long" } : null;
}

export function readTemplate(draft: TemplateDraft, pantry: Pantry): ReadTemplate {
  const problems: TemplateProblem[] = [];
  const waiting = draft.parts.some((part) => part.fresh);
  const name = clean(draft.name);
  if (name.length > MAX_NAME) {
    problems.push({ at: "name", code: "name_too_long" });
  } else if (name === "" && !waiting) {
    // A new template isn't asked for its name while its first group is still being made.
    problems.push({ at: "name", code: "name_required" });
  }
  if (draft.type === null && !waiting) {
    problems.push({ at: "type", code: "type_required" });
  }
  if (draft.parts.length === 0) {
    problems.push({ at: "template", code: "no_parts" });
  }
  const parts: TemplatePartInput[] = [];
  for (const part of draft.parts) {
    const problem = part.fresh ? null : problemIn(pantry, part);
    if (problem !== null) {
      problems.push({ at: "part", partId: part.id, ...problem });
    }
    const { min, max } = countsOf(part);
    if (problem !== null || min === null || max === null) {
      continue;
    }
    const instructions = clean(part.instructions);
    parts.push({
      id: part.id,
      name: clean(part.name),
      min_count: min,
      max_count: max === Infinity ? null : max,
      instructions: instructions === "" ? null : instructions,
      rows: part.rows.map((row) => ({ food_id: row.foodId, amount_each: amountOf(row.amount) ?? 0, ticked: isFoldable(pantry, row) ? [...row.ticked] : [] })),
    });
  }
  return { value: problems.length > 0 || waiting || draft.type === null ? null : { name, type: draft.type, parts }, problems, waiting };
}
