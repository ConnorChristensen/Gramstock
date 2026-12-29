// F8: what a cook says was used, held against the recipe. The recipe's lines are shown one row per food; a row can be
// changed, filled by a product of its category, or left out, and foods the recipe doesn't have can be added. What comes
// of it is what stock is asked for and nutrition is worked out from. The recipe stays as it is.
import type { CookPlan, UsedLine } from "@gramstock/recipes-contract/inputs";
import type { AvailableView } from "@gramstock/stock-contract/inputs";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import type { FoodId } from "@gramstock/shared/ids";
import { fail, positiveGrams } from "./support.ts";
import type { UsableLine } from "./usable.ts";

/** What the recipe takes of one food, over all its lines, in thousandths. `optional` is the part of `amount` that is. */
export interface Row {
  readonly food_id: FoodId;
  readonly amount: number;
  readonly optional: number;
}

/** One row per food, in the order first used. */
export function rowsOf(ingredients: readonly UsableLine[]): Row[] {
  const rows = new Map<FoodId, Row>();
  for (const { food_id, amount, optional } of ingredients) {
    const row = rows.get(food_id) ?? { food_id, amount: 0, optional: 0 };
    rows.set(food_id, { food_id, amount: row.amount + amount, optional: row.optional + (optional ? amount : 0) });
  }
  return [...rows.values()];
}

/**
 * The lines that were used, to calculate with. A line in place of a row is optional as far as the row was: what is
 * short of the optional part is no shortfall (D11). A line of its own is required.
 */
export function usedLines(used: readonly UsedLine[], rows: readonly Row[]): UsableLine[] {
  return used.flatMap((line, index) => {
    const amount = positiveGrams(line.amount, `used.${String(index)}.amount`);
    const row = line.for_food === null ? undefined : (rows.find((each) => each.food_id === line.for_food) ?? fail({ code: "invalid_input", field: `used.${String(index)}.for_food`, reason: "not_in_recipe" }));
    const optional = row === undefined ? 0 : row.optional === row.amount ? amount : Math.min(row.optional, Math.max(0, amount - (row.amount - row.optional)));
    return [
      { food_id: line.food_id, amount: Millilitres.parse(amount - optional), optional: false },
      { food_id: line.food_id, amount: Millilitres.parse(optional), optional: true },
    ].filter((part) => part.amount > 0);
  });
}

/** The products of a row's category that there is some of: what the person could have used (F8). */
function productsIn(view: AvailableView | undefined, food: FoodId) {
  return view?.status === "stocked" ? view.holdings.filter((holding) => holding.product_id !== food && holding.own_amount > 0) : [];
}

/**
 * The rows as the log shows them. With one product of a category in stock it is filled in; with more, the person says
 * which; with none, or for a row that is a product itself, the row's own food is.
 */
export function rowViews(rows: readonly Row[], stock: ReadonlyMap<FoodId, AvailableView>): CookPlan["rows"] {
  return rows.map((row) => {
    // In the product's own measure, which is what a line of it is in (B8).
    const choices = productsIn(stock.get(row.food_id), row.food_id).map((holding) => ({ food_id: holding.product_id, amount: Millilitres.parse(holding.amount === 0 ? row.amount : Math.round((row.amount * holding.own_amount) / holding.amount)) }));
    const [only, second] = choices;
    return {
      food_id: row.food_id,
      amount: Millilitres.parse(row.amount),
      optional_amount: Millilitres.parse(row.optional),
      fill: second !== undefined ? null : (only ?? { food_id: row.food_id, amount: Millilitres.parse(row.amount) }),
      choices: second === undefined ? [] : choices,
    };
  });
}
