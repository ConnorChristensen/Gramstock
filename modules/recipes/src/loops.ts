// E5: a recipe must not use itself, through any number of other recipes or categories. A recipe "uses" another
// when an ingredient is that recipe's dish, or a category with that dish somewhere inside. A loop is looked for
// whenever a recipe is read or saved and is never stored (decisions/recipes.md).
import type { LoopLink } from "@gramstock/recipes-contract/inputs";
import type { FoodId, RecipeId } from "@gramstock/shared/ids";

/** One recipe using another, and the ingredient food it does so through. */
export interface Use {
  readonly food: FoodId;
  readonly recipe: RecipeId;
}

export type Uses = ReadonlyMap<RecipeId, readonly Use[]>;

/**
 * Who uses whom. `ingredients` lists each recipe's ingredient foods, `dishes` says which recipe a food is the
 * dish of, and `inside` holds, for each ingredient that is a category, every food in it at any depth.
 */
export function usesOf(
  ingredients: ReadonlyMap<RecipeId, readonly FoodId[]>,
  dishes: ReadonlyMap<FoodId, RecipeId>,
  inside: ReadonlyMap<FoodId, readonly FoodId[]>,
): Uses {
  return new Map(
    Array.from(ingredients, ([recipe, foods]) => {
      const uses: Use[] = [];
      for (const food of [...new Set(foods)].sort()) {
        for (const member of [food, ...(inside.get(food) ?? [])]) {
          const used = dishes.get(member);
          if (used !== undefined) {
            uses.push({ food, recipe: used });
          }
        }
      }
      return [recipe, uses];
    }),
  );
}

/** Every recipe reachable from `start`, `start` first, nearest first, each with the links that lead to it. */
function walk(uses: Uses, start: RecipeId): Map<RecipeId, LoopLink[]> {
  const paths = new Map<RecipeId, LoopLink[]>([[start, []]]);
  // A Map is iterated in insertion order, entries added on the way included: a breadth-first walk.
  for (const [recipe, path] of paths) {
    for (const use of uses.get(recipe) ?? []) {
      if (!paths.has(use.recipe)) {
        paths.set(use.recipe, [...path, { recipe_id: recipe, food_id: use.food }]);
      }
    }
  }
  return paths;
}

/** The shortest loop that `recipe` is part of, or null. */
export function loopThrough(uses: Uses, recipe: RecipeId): LoopLink[] | null {
  for (const [from, path] of walk(uses, recipe)) {
    const back = (uses.get(from) ?? []).find((use) => use.recipe === recipe);
    if (back !== undefined) {
      return [...path, { recipe_id: from, food_id: back.food }];
    }
  }
  return null;
}

/** The loop that `recipe` is in, or else the nearest one it leads into, since that stops it being made too. */
export function loopFrom(uses: Uses, recipe: RecipeId): LoopLink[] | null {
  for (const reached of walk(uses, recipe).keys()) {
    const loop = loopThrough(uses, reached);
    if (loop !== null) {
      return loop;
    }
  }
  return null;
}
