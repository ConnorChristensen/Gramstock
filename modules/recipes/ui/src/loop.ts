// E5: a loop said by the names of its recipes, ending where it began.
import type { LoopPath } from "@gramstock/recipes-contract/inputs";
import type { RecipeId } from "@gramstock/shared/ids";

export function loopChain(path: LoopPath, nameOf: (id: RecipeId) => string): string {
  const [first] = path;
  const names = path.map((link) => nameOf(link.recipe_id));
  return [...names, ...(first === undefined ? [] : [nameOf(first.recipe_id)])].join(" → ");
}
