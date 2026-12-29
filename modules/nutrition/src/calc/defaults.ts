// The default values a food gets from the categories above it (B5b): for each nutrient the nearest category that has it.
// Only what someone set on a category counts, never its range (B5), so nothing is worked out from itself.
import type { FoodDefaults, FoodValue } from "@gramstock/nutrition-contract/inputs";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { resolveInherited } from "@gramstock/shared/inheritance";
import type { Ancestor } from "@gramstock/shared/inheritance";
import { NutrientCode } from "@gramstock/shared/nutrient-code";

/** What is set on one category. */
export interface CategoryValues {
  readonly measure: Measure;
  readonly values: readonly FoodValue[];
}

export interface DefaultsFood {
  readonly id: FoodId;
  readonly measure: Measure;
  readonly above: readonly Ancestor[];
}

/** Where a value came from doesn't make two of them differ. */
const sameValue = (a: FoodValue, b: FoodValue): boolean => a.per_100 === b.per_100 && a.per_measure === b.per_measure;

/** `categories` holds those with values that aren't deleted; a deleted one gives none, while what is above it still counts (B18). */
export function defaultsFor(food: DefaultsFood, categories: ReadonlyMap<FoodId, CategoryValues>): FoodDefaults {
  const setters = [...new Set(food.above.map((each) => each.category))].flatMap((id) => {
    const found = categories.get(id);
    return found === undefined || found.values.length === 0 ? [] : [{ id, ...found }];
  });
  const usable = setters.filter((setter) => setter.measure === food.measure);
  const values: FoodValue[] = [];
  const from = new Set<FoodId>();
  const conflicts: FoodDefaults["conflicts"] = [];
  for (const code of NutrientCode.options) {
    const set = new Map(usable.flatMap(({ id, values: all }) => all.filter((value) => value.code === code).map((value) => [id, value] as const)));
    const found = resolveInherited({ food: food.id, ancestors: food.above, values: set, equals: sameValue });
    if (found.kind === "inherited") {
      values.push(found.value);
      from.add(found.from);
    } else if (found.kind === "conflict") {
      conflicts.push({ code, category_ids: found.candidates.map((candidate) => candidate.category) });
    }
  }
  const other_measure = setters.filter((setter) => setter.measure !== food.measure).map((setter) => setter.id);
  // One nutrient in conflict says the categories are about different foods, so none of their values is trusted.
  return conflicts.length > 0 ? { values: [], from: [], conflicts, other_measure } : { values, from: [...from], conflicts, other_measure };
}
