// The figures of what meals serve, read and worked out: for the week's totals, and for saving a day that has ended.
import type { Served } from "@gramstock/nutrition-contract/inputs";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { FoodId, RecipeId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { boundsOf, weightPer100 } from "./calc/bounds.ts";
import { noValues, recipeFigures } from "./calc/recipe.ts";
import type { Figures } from "./calc/recipe.ts";
import { savedFigures } from "./cooks.ts";
import { viaRecipes } from "./recipes-access.ts";
import { fail } from "./support.ts";
import { linesOf, openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

export interface Valued {
  readonly figures: Figures;
  /** Its own dish, when the finished weight behind it is estimated (F11). */
  readonly estimated: FoodId | null;
}

/** The figures per 100 of everything the meals serve, each read once. */
export async function valueMeals(deps: TreeDependencies, context: RequestContext, served: readonly Served[]): Promise<(item: Served) => Valued> {
  const { recipes } = deps;
  const tree = openTree(deps, context);
  const foods = served.flatMap((item) => (item.kind === "food" ? [item.food_id] : []));
  const views = new Map<RecipeId, Awaited<ReturnType<NonNullable<typeof recipes>["getRecipe"]>>>();
  for (const item of served) {
    if (item.kind === "food" || item.kind === "lines" || views.has(item.recipe_id)) {
      continue;
    }
    if (recipes === null) {
      return fail({ code: "recipe_not_found", recipe_id: item.recipe_id });
    }
    views.set(item.recipe_id, await viaRecipes(() => recipes.getRecipe(context, { id: item.recipe_id })));
  }
  // D12: a batch counts as it was cooked, where that was kept.
  const cooked = await savedFigures(deps.storage, served.flatMap((item) => (item.kind === "cook" ? [item.cook_id] : [])));
  // A deleted recipe still says what it held: what was cooked from it is still eaten.
  const lines = new Map([...views].map(([id, view]) => [id, linesOf({ ...view, recipe: { ...view.recipe, archived_at: null } })]));
  const loose = served.flatMap((item) => (item.kind === "lines" ? item.lines : []));
  await tree.load([...foods, ...[...[...lines.values()].flat(), ...loose].map((line) => line.food_id)]);
  const byRecipe = new Map<RecipeId, Valued>();
  for (const [id, view] of views) {
    const held = lines.get(id) ?? [];
    const finished = view.finished.weight_g;
    if (held.length === 0 || finished === null) {
      // Eaten all the same: its dish is a food with no values (E6).
      byRecipe.set(id, { figures: noValues(view.recipe.output_food_id, boundsOf(weightPer100("g")), weightPer100("g")), estimated: null });
      continue;
    }
    const figures = recipeFigures(
      held.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })),
      toNumber(finished),
      view.finished.estimated,
    );
    byRecipe.set(id, { figures, estimated: figures.accuracy.weight_estimated ? view.recipe.output_food_id : null });
  }
  return (item) => {
    if (item.kind === "food") {
      const figures = tree.figures(item.food_id);
      return { figures, estimated: figures.accuracy.weight_estimated ? item.food_id : null };
    }
    if (item.kind === "lines") {
      // A bowl has no weighed weight: what goes in is what it makes.
      const figures = recipeFigures(item.lines.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })), item.finished_g, true);
      return { figures, estimated: null };
    }
    const live = byRecipe.get(item.recipe_id) ?? fail({ code: "recipe_not_found", recipe_id: item.recipe_id });
    const saved = item.kind === "cook" ? cooked.get(item.cook_id) : undefined;
    if (saved === undefined) {
      return live;
    }
    // A batch from before food groups were kept counts them as its recipe has them now.
    const figures = { ...saved, group: saved.group ?? live.figures.group };
    return { figures, estimated: saved.accuracy.weight_estimated ? (views.get(item.recipe_id)?.recipe.output_food_id ?? null) : null };
  };
}
