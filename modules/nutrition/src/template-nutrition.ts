// One bowl of a template (E12) as a range over the foods each part could take today: those in the house, up to its
// maximum, and any it allows for what is short of its minimum. Without stock, all it allows, to its maximum. Worked out
// on each read.
import type { Nutrition } from "@gramstock/nutrition-contract/api";
import { GetTemplateNutritionInput } from "@gramstock/nutrition-contract/inputs";
import type { PartShare, TemplateNutrition } from "@gramstock/nutrition-contract/inputs";
import { mostPer100g } from "@gramstock/nutrition-contract/nutrients";
import type { NutrientValue, Spread, ValueRange } from "@gramstock/nutrition-contract/values";
import type { TemplateStock, TemplateView } from "@gramstock/recipes-contract/inputs";
import { allowedFoods } from "@gramstock/recipes-contract/records";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { eachNutrient, rounded, roundedAll, roundedNumber } from "./calc/figures.ts";
import { addSpreads, mergeAccuracy, missingShares, noValue, widthOf } from "./calc/recipe.ts";
import { bowlFigures, poolsOf } from "./calc/template.ts";
import type { BowlPart } from "./calc/template.ts";
import { viaRecipes } from "./recipes-access.ts";
import { requireTracking } from "./settings.ts";
import { fail, parseInput, requirePermission } from "./support.ts";
import { openTree } from "./tree.ts";
import type { TreeDependencies } from "./tree.ts";

type Part = TemplateView["parts"][number];

interface Filled extends BowlPart {
  readonly part: Part;
  readonly foods: readonly FoodId[];
  readonly in_stock: boolean;
  /** The foods the figures are worked out over. */
  readonly candidates: BowlPart["stocked"];
}

/** The range over what is known of the energy of several foods per 100, as a category's is. */
function across(values: readonly NutrientValue[], missing: FoodId): NutrientValue {
  const known = values.flatMap((value): ValueRange[] => (value.status === "known" ? [value.range] : []));
  if (known.length === 0) {
    return noValue(missing, mostPer100g("energy_kcal"));
  }
  const min = Math.min(...known.map((range) => range.min));
  const max = Math.max(...known.map((range) => range.max));
  const avg = Math.min(max, Math.max(min, known.reduce((all, range) => all + range.avg, 0) / known.length));
  return { status: "known", range: { min, avg, max } };
}

export function templateNutritionOperations(deps: TreeDependencies): Pick<Nutrition, "getTemplateNutrition"> {
  const { storage, recipes, stock } = deps;
  return {
    async getTemplateNutrition(context, raw): Promise<TemplateNutrition> {
      requirePermission(context, "nutrition:read");
      const { template_id, times } = parseInput(GetTemplateNutritionInput, raw);
      await requireTracking(storage, context);
      if (recipes === null) {
        return fail({ code: "template_not_found", template_id });
      }
      const view = await viaRecipes(() => recipes.getTemplate(context, { id: template_id }));
      const house: TemplateStock | null = stock === null ? null : await viaRecipes(() => recipes.checkTemplateStock(context, { id: template_id, times }));
      const tree = openTree(deps, context);
      await tree.load(view.parts.flatMap((part) => allowedFoods(part.rows).map((food) => food.food_id)));

      const filled = view.parts.map((part): Filled => {
        const allowed = allowedFoods(part.rows).filter((choice) => tree.view(choice.food_id)?.food.archived_at === null);
        // In the house: what stock has enough of, or what can be made for it (E8).
        const there = new Set(house?.parts.find((other) => other.id === part.id)?.foods.flatMap((food) => (food.relies_on === null ? [] : [food.food_id])) ?? []);
        const stocked = allowed.filter((choice) => there.has(choice.food_id));
        const linesOf = (choices: typeof allowed) => choices.map((choice) => ({ amount: choice.amount_each * times, figures: tree.figures(choice.food_id) }));
        const first = house === null ? allowed : stocked;
        const others = allowed.filter((choice) => !first.includes(choice));
        const bowlPart: BowlPart = {
          min_count: part.min_count,
          max_count: part.max_count,
          stocked: linesOf(first),
          others: linesOf(others),
          stands_for: part.rows[0]?.food_id ?? fail({ code: "invalid_input", field: "parts", reason: "no_rows" }),
        };
        const used = poolsOf(bowlPart).map((pool) => pool.foods);
        const taken = [...(used.includes(bowlPart.stocked) ? first : []), ...(used.includes(bowlPart.others) ? others : [])];
        return {
          ...bowlPart,
          part,
          foods: taken.map((choice) => choice.food_id),
          in_stock: stocked.length > 0,
          candidates: used.flat(),
        };
      });
      const bowl = bowlFigures(filled);

      /** The products a food's energy comes from: a category's are those inside it. */
      const productsOf = (food: FoodId): FoodId[] => {
        const category = tree.category(food);
        if (category !== null) {
          return category.used.flatMap((product) => (product.energy.status === "known" ? [product.food_id] : []));
        }
        return tree.figures(food).values.energy_kcal.status === "known" ? [food] : [];
      };
      const perOf = (foods: readonly FoodId[]): Measure | "mixed" => {
        const measures = new Set(foods.map((food) => tree.view(food)?.food.measure ?? "g"));
        const [measure = "g"] = measures;
        return measures.size > 1 ? "mixed" : measure;
      };
      const ranges = filled.flatMap((each, index): PartShare[] => {
        const values = bowl.parts[index];
        const adds = eachNutrient((code) => (values === undefined ? 0 : roundedNumber(widthOf(values[code]))));
        if (!Object.values(adds).some((add) => add > 0)) {
          return [];
        }
        return [
          {
            part_id: each.part.id,
            name: each.part.name,
            food_id: each.stands_for,
            per: perOf(each.foods),
            energy: rounded(across(each.candidates.map((candidate) => candidate.figures.values.energy_kcal), each.stands_for)),
            products: new Set(each.foods.flatMap(productsOf)).size,
            in_stock: each.in_stock,
            adds,
          },
        ];
      });
      // A food two parts may take could go in the bowl twice.
      const gaps = new Map<FoodId, Spread>();
      for (const candidate of filled.flatMap((each) => each.candidates)) {
        addSpreads(gaps, candidate.figures.gaps, candidate.amount / 100);
      }
      return {
        template_id,
        times,
        values: roundedAll(bowl.values),
        accuracy: mergeAccuracy(filled.flatMap((each) => each.candidates.map((candidate) => candidate.figures.accuracy))),
        stock_known: house !== null,
        ranges,
        missing_values: missingShares(gaps).map(({ food_id, could_add }) => ({ food_id, could_add: eachNutrient((code) => roundedNumber(could_add[code])) })),
      };
    },
  };
}
