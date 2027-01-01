// A cooked batch keeps the figures it had when it was cooked (E4, D12), so that its leftovers stay the same whatever
// happens to the recipe or the stock. The cook workflow works them out before anything changes, then saves them.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { PrepareCookInput, RemoveCookInput, SaveCookInput } from "@gramstock/nutrition-contract/inputs";
import type { CookNutrition } from "@gramstock/nutrition-contract/inputs";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { CookId } from "@gramstock/shared/ids";
import { boundsOf, weightPer100 } from "./calc/bounds.ts";
import { noValues, recipeFigures } from "./calc/recipe.ts";
import { publish } from "./events.ts";
import { figuresOfKept, keptOf, rowsOf } from "./kept.ts";
import type { SavedFigures } from "./kept.ts";
import { viaRecipes } from "./recipes-access.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { linesOf, openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

export interface CookDependencies extends TreeDependencies {
  readonly now: () => Timestamp;
}

/** The saved figures of those cooks that have them. */
export async function savedFigures(storage: NutritionStorage, cooks: readonly CookId[]): Promise<ReadonlyMap<CookId, SavedFigures>> {
  return storage.transaction(async (tx) => {
    const found = new Map<CookId, SavedFigures>();
    for (const cook of new Set(cooks)) {
      const record = await tx.getCook(cook);
      if (record !== null) {
        found.set(cook, figuresOfKept(record, await tx.listCookValues(cook), await tx.listCookGroups(cook)));
      }
    }
    return found;
  });
}

export function cookOperations(deps: CookDependencies): Pick<Nutrition, "prepareCook" | "saveCook" | "removeCook" | "listCooks"> {
  const { storage, recipes, now } = deps;
  return {
    async listCooks(context) {
      requirePermission(context, "nutrition:read");
      return { cook_ids: await storage.transaction((tx) => tx.listCooks()) };
    },

    async prepareCook(context, raw): Promise<CookNutrition> {
      requirePermission(context, "nutrition:read");
      const { recipe_id, finished_weight_g, used } = parseInput(PrepareCookInput, raw);
      if (recipes === null) {
        return fail({ code: "recipe_not_found", recipe_id });
      }
      const view = await viaRecipes(() => recipes.getRecipe(context, { id: recipe_id }));
      const lines = used?.lines ?? linesOf(view);
      // The weight the cook is about to save replaces the estimate.
      const measured = finished_weight_g !== null && view.finished.estimated;
      // What was used is all in what was made, so its values are over that weight.
      const finished = used?.made_g ?? (measured ? finished_weight_g : view.finished.weight_g === null ? null : toNumber(view.finished.weight_g));
      let figures = noValues(view.recipe.output_food_id, boundsOf(weightPer100("g")), weightPer100("g"));
      if (lines.length > 0 && finished !== null) {
        const tree = openTree(deps, context);
        await tree.load(lines.map((line) => line.food_id));
        figures = recipeFigures(
          lines.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })),
          finished,
          view.finished.estimated && !measured,
        );
      }
      return keptOf(figures);
    },

    async saveCook(context, raw) {
      requirePermission(context, "nutrition:write");
      const { cook_id, nutrition } = parseInput(SaveCookInput, raw);
      await storage.transaction(async (tx) => {
        // A retry: the first figures are the ones from before stock changed.
        if ((await tx.getCook(cook_id)) !== null) {
          return;
        }
        const stamp = now();
        const stamps = { created_at: stamp, updated_at: stamp };
        const { basis, values, groups } = rowsOf(nutrition);
        await tx.insertCook({ cook_id, ...basis, ...stamps });
        await tx.insertCookValues(values.map((row) => ({ cook_id, ...row, ...stamps })));
        await tx.insertCookGroups(groups.map((row) => ({ cook_id, ...row, ...stamps })));
        await publish(tx, stamp, { type: "nutrition.cook_values.changed", subject: cook_id, data: {} });
      });
    },

    async removeCook(context, raw) {
      requirePermission(context, "nutrition:write");
      const { cook_id } = parseInput(RemoveCookInput, raw);
      await storage.transaction(async (tx) => {
        if (await tx.deleteCook(cook_id)) {
          await publish(tx, now(), { type: "nutrition.cook_values.changed", subject: cook_id, data: {} });
        }
      });
    },
  };
}
