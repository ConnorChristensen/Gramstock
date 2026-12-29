// Reads what decides which food group foods are in: the household's answers, the categories above each food when a
// category has an answer, and the source categories kept with the food.
import type { CatalogForNutrition } from "@gramstock/nutrition-contract/ports";
import type { NutritionStorage } from "@gramstock/nutrition-contract/storage";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";
import { membershipOf } from "./calc/groups.ts";
import type { Membership } from "./calc/groups.ts";
import { MATCH_RULES } from "./data/food-group-matches.ts";

/** The key of the household's pick when categories disagree (B6). */
export const GROUP_SETTING_KEY = "nutrition.food_group";

const AT_ONCE = 5000;

export interface GroupDependencies {
  readonly storage: NutritionStorage;
  readonly catalog: CatalogForNutrition;
}

/** One request's reading of the answers; ask `of` for the foods. */
export async function openGroups(deps: GroupDependencies, context: RequestContext) {
  const { storage, catalog } = deps;
  // Fruit and vegetables is the only group, so every answer is about it.
  const tags = await storage.transaction((tx) => tx.listGroupTags());
  const tagged = tags.length === 0 ? [] : await catalog.getFoods(context, { ids: tags.map((tag) => tag.food_id) });
  // B18: a deleted category passes nothing on.
  const gone = new Set(tagged.filter((view) => view.kind === "category" && view.food.archived_at !== null).map((view) => view.food.id));
  const answers = new Map(tags.filter((tag) => !gone.has(tag.food_id)).map((tag) => [tag.food_id, tag.in_group]));
  const inherits = tagged.some((view) => view.kind === "category" && !gone.has(view.food.id));

  return {
    async of(ids: readonly FoodId[]): Promise<ReadonlyMap<FoodId, Membership>> {
      const categories = new Map<FoodId, string[]>();
      for (let at = 0; at < ids.length; at += AT_ONCE) {
        for (const ref of await catalog.externalRefs(context, { ids: ids.slice(at, at + AT_ONCE) })) {
          if (ref.source === "open_food_facts") {
            categories.set(ref.food_id, [...(categories.get(ref.food_id) ?? []), ...(ref.source_categories ?? [])]);
          }
        }
      }
      const found = new Map<FoodId, Membership>();
      for (const food of ids) {
        const own = answers.has(food);
        const ancestors = inherits && !own ? await catalog.ancestors(context, { id: food }) : [];
        const disagree = new Set(ancestors.flatMap((above) => answers.get(above.category) ?? [])).size > 1;
        const choice = disagree ? (await catalog.inheritanceChoices(context, { id: food })).find((each) => each.setting_key === GROUP_SETTING_KEY)?.winning_category_id : undefined;
        found.set(food, membershipOf({ food, answers, ancestors, choice, categories: categories.get(food) ?? [], rules: MATCH_RULES }));
      }
      return found;
    },
  };
}
