// A cooked batch keeps the figures it had when it was cooked (E4, D12), so that its leftovers stay the same whatever
// happens to the recipe or the stock. The cook workflow works them out before anything changes, then saves them.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { PrepareCookInput, RemoveCookInput, SaveCookInput } from "@gramstock/nutrition-contract/inputs";
import type { CookNutrition } from "@gramstock/nutrition-contract/inputs";
import { Per100 } from "@gramstock/nutrition-contract/nutrients";
import type { CookGroupRecord, CookRecord, CookValueRecord } from "@gramstock/nutrition-contract/records";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import type { NutrientValue } from "@gramstock/nutrition-contract/values";
import { toNumber } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { CookId } from "@gramstock/shared/ids";
import { NutrientCode } from "@gramstock/shared/nutrient-code";
import { eachNutrient, rounded, roundedAll, roundedNumber } from "./calc/figures.ts";
import { nothingKnown, recipeFigures } from "./calc/recipe.ts";
import type { Figures } from "./calc/recipe.ts";
import { publish } from "./events.ts";
import { viaRecipes } from "./recipes-access.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { linesOf, openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

export interface CookDependencies extends TreeDependencies {
  readonly now: () => Timestamp;
}

/** Per 100 is stored in whole thousandths. */
const thousandths = (value: number): Per100 => Per100.parse(Math.round(value * 1000));

function valueOf(record: CookRecord, row: CookValueRecord | undefined, code: NutrientCode): NutrientValue {
  const missing = record.missing[code] ?? [];
  if (row === undefined) {
    return { status: "unknown", missing };
  }
  const range = { min: toNumber(row.min), avg: toNumber(row.avg), max: toNumber(row.max) };
  return row.partial ? { status: "at_least", range, missing } : { status: "known", range };
}

/** A saved batch's figures; `group` is missing for one cooked before food groups were kept. */
export type SavedFigures = Omit<Figures, "group" | "guessed"> & Partial<Pick<Figures, "group" | "guessed">>;

function groupOf(record: CookRecord, row: CookGroupRecord | undefined): NutrientValue | undefined {
  if (row === undefined) {
    return record.group_missing.length === 0 ? undefined : { status: "unknown", missing: record.group_missing };
  }
  const range = { min: toNumber(row.min), avg: toNumber(row.avg), max: toNumber(row.max) };
  return row.partial ? { status: "at_least", range, missing: record.group_missing } : { status: "known", range };
}

/** The saved figures of those cooks that have them. */
export async function savedFigures(storage: NutritionStorage, cooks: readonly CookId[]): Promise<ReadonlyMap<CookId, SavedFigures>> {
  return storage.transaction(async (tx) => {
    const found = new Map<CookId, SavedFigures>();
    for (const cook of new Set(cooks)) {
      const record = await tx.getCook(cook);
      if (record === null) {
        continue;
      }
      const rows = new Map((await tx.listCookValues(cook)).map((row) => [row.nutrient_code, row]));
      // Fruit and vegetables is the only group.
      const group = groupOf(record, (await tx.listCookGroups(cook))[0]);
      found.set(cook, {
        values: eachNutrient((code) => valueOf(record, rows.get(code), code)),
        accuracy: { weight_estimated: record.weight_estimated, generic: record.generic, assumed_density: record.assumed_density, to_taste: record.excluded_to_taste },
        spreads: new Map(record.spreads.map((spread) => [spread.food_id, spread.adds])),
        ...(group === undefined ? {} : { group, guessed: record.guessed }),
      });
    }
    return found;
  });
}

export function cookOperations(deps: CookDependencies): Pick<Nutrition, "prepareCook" | "saveCook" | "removeCook"> {
  const { storage, recipes, now } = deps;
  return {
    async prepareCook(context, raw): Promise<CookNutrition> {
      requirePermission(context, "nutrition:read");
      const { recipe_id, finished_weight_g } = parseInput(PrepareCookInput, raw);
      if (recipes === null) {
        return fail({ code: "recipe_not_found", recipe_id });
      }
      const view = await viaRecipes(() => recipes.getRecipe(context, { id: recipe_id }));
      const lines = linesOf(view);
      // The weight the cook is about to save replaces the estimate.
      const measured = finished_weight_g !== null && view.finished.estimated;
      const finished = measured ? finished_weight_g : view.finished.weight_g === null ? null : toNumber(view.finished.weight_g);
      let figures = nothingKnown(view.recipe.output_food_id);
      if (lines.length > 0 && finished !== null) {
        const tree = openTree(deps, context);
        await tree.load(lines.map((line) => line.food_id));
        figures = recipeFigures(
          lines.map((line) => ({ amount: line.amount, figures: tree.figures(line.food_id) })),
          finished,
          view.finished.estimated && !measured,
        );
      }
      const { weight_estimated, generic, assumed_density, to_taste } = figures.accuracy;
      return {
        values: roundedAll(figures.values),
        weight_estimated,
        generic,
        spreads: [...figures.spreads].map(([food_id, spread]) => ({ food_id, adds: eachNutrient((code) => roundedNumber(spread[code])) })),
        assumed_density,
        to_taste,
        fruit_veg: rounded(figures.group),
        guessed: [...figures.guessed],
      };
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
        const missing: CookRecord["missing"] = {};
        const rows: CookValueRecord[] = [];
        for (const code of NutrientCode.options) {
          const value = nutrition.values[code];
          if (value.status !== "known") {
            missing[code] = value.missing;
          }
          if (value.status !== "unknown") {
            const { min, avg, max } = value.range;
            rows.push({ cook_id, nutrient_code: code, min: thousandths(min), avg: thousandths(avg), max: thousandths(max), partial: value.status === "at_least", ...stamps });
          }
        }
        const { weight_estimated, generic, spreads, assumed_density, to_taste, fruit_veg, guessed } = nutrition;
        const group_missing = fruit_veg === undefined || fruit_veg.status === "known" ? [] : fruit_veg.missing;
        await tx.insertCook({ cook_id, weight_estimated, generic, spreads, assumed_density, excluded_to_taste: to_taste, missing, group_missing, guessed, ...stamps });
        await tx.insertCookValues(rows);
        if (fruit_veg !== undefined && fruit_veg.status !== "unknown") {
          const { min, avg, max } = fruit_veg.range;
          await tx.insertCookGroups([{ cook_id, food_group_id: "fruit_veg", min: thousandths(min), avg: thousandths(avg), max: thousandths(max), partial: fruit_veg.status === "at_least", ...stamps }]);
        }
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
