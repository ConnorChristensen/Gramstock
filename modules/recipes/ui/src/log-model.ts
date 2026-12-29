// What "Log a meal" works out from what is typed (F8, F15), as pure functions. Amounts are summed in whole
// thousandths of a g or ml, so that 1000.3 less 0.1 is exactly 1000.2.
import type { UsedLine } from "@gramstock/recipes-contract/inputs";
import type { MealPlanWire } from "@gramstock/recipes-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import { amountFromZero } from "./cook-model.ts";

/** One thing to say what went in: a food of a recipe, or a group of a template. */
export interface LogRow {
  readonly key: string;
  /** The recipe's food that what is used stands in place of; null for a group of a template. */
  readonly for_food: FoodId | null;
  readonly name: string;
  /** What the recipe or the template says, to show under the name; null when a group's foods differ. */
  readonly want: string | null;
  /** What it starts with; null when the person says which food. */
  readonly fill: TypedLine | null;
  /** The foods to say it from, each with the amount that choosing it starts with. */
  readonly choices: readonly { readonly food_id: FoodId; readonly text: string; readonly in_stock: number | null }[];
  /** The amount a food looked up in its place starts with. */
  readonly other: string;
}

/** One food as typed; `text` is its amount, in the food's measure. */
export interface TypedLine {
  readonly food_id: FoodId;
  readonly text: string;
}

/** What the person has changed about a row. No line and not `out` is a row still to be answered. */
export interface RowState {
  readonly lines: readonly TypedLine[];
  readonly out: boolean;
}

export const typedLine = (food_id: FoodId, amount: number): TypedLine => ({ food_id, text: String(amount) });

/** A row as it starts: with its line, or with the question which food (F8, F15). */
export const filledRow = (row: LogRow): RowState => ({ lines: row.fill === null ? [] : [row.fill], out: false });

type RecipeRow = MealPlanWire["rows"][number];

/** A recipe's row, filled with the recipe's amount. `held` is what is in stock of a food that is kept. */
export function recipeRow(row: RecipeRow, name: string, want: string, held: ReadonlyMap<FoodId, { readonly amount: number }>): LogRow {
  return {
    key: row.food_id,
    for_food: row.food_id,
    name,
    want,
    fill: row.fill === null ? null : typedLine(row.fill.food_id, row.fill.amount),
    choices: row.choices.map((choice) => ({ food_id: choice.food_id, text: String(choice.amount), in_stock: held.get(choice.food_id)?.amount ?? null })),
    other: String(row.amount),
  };
}

/** An amount above 0, or null. */
export function lineAmount(line: TypedLine): number | null {
  const amount = amountFromZero(line.text);
  return amount !== null && amount > 0 ? amount : null;
}

/** The lines that can be read, to plan and cook with; `for_food` is the row each stands in place of. */
export function usedOf(rows: readonly { readonly for_food: FoodId | null; readonly state: RowState }[], extra: readonly TypedLine[]): UsedLine[] {
  const used = (for_food: FoodId | null, line: TypedLine): UsedLine[] => {
    const amount = lineAmount(line);
    return amount === null ? [] : [{ for_food, food_id: line.food_id, amount }];
  };
  return [...rows.flatMap((row) => row.state.lines.flatMap((line) => used(row.for_food, line))), ...extra.flatMap((line) => used(null, line))];
}

/** Why the meal can't be saved yet: the first thing to put right, top to bottom. */
export type Stop =
  | { readonly kind: "choose"; readonly name: string }
  | { readonly kind: "amount"; readonly food_id: FoodId }
  | { readonly kind: "what" | "no_food" | "made" | "ate" | "over" | "nobody" | "slot" | "date" };

export interface Checked {
  /** A meal without a recipe has no name yet. */
  readonly unnamed: boolean;
  /** It has no recipe or template and nobody ate any, so there would be nothing to show for it (F15). */
  readonly nobody: boolean;
  readonly rows: readonly { readonly name: string; readonly state: RowState }[];
  readonly extra: readonly TypedLine[];
  /** Null when it can't be read. */
  readonly made: number | null;
  /** The sum of what was eaten; null when a box can't be read. */
  readonly eaten: number | null;
  /** Eaten "now" is asked without a plan, and has to be typed. */
  readonly eatenMissing: boolean;
  /** A meal to be added to the plan has no slot chosen. */
  readonly slotMissing: boolean;
  /** Leftovers that need a date have none. */
  readonly dateMissing: boolean;
}

export function stopOf(checked: Checked): Stop | null {
  if (checked.unnamed) {
    return { kind: "what" };
  }
  const open = checked.rows.find((row) => !row.state.out && row.state.lines.length === 0);
  if (open !== undefined) {
    return { kind: "choose", name: open.name };
  }
  const lines = [...checked.rows.flatMap((row) => row.state.lines), ...checked.extra];
  const bad = lines.find((line) => lineAmount(line) === null);
  if (bad !== undefined) {
    return { kind: "amount", food_id: bad.food_id };
  }
  if (lines.length === 0) {
    return { kind: "no_food" };
  }
  if (checked.made === null || checked.made <= 0) {
    return { kind: "made" };
  }
  if (checked.eaten === null || checked.eatenMissing) {
    return { kind: "ate" };
  }
  if (checked.eaten > checked.made) {
    return { kind: "over" };
  }
  if (checked.nobody) {
    return { kind: "nobody" };
  }
  if (checked.slotMissing) {
    return { kind: "slot" };
  }
  return checked.dateMissing ? { kind: "date" } : null;
}
