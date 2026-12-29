// Which foods are fruit or vegetables (I3): those in one of the household's two special categories (B20), at any depth,
// and the two categories themselves. There is nothing to answer or guess, and nothing is stored.
import type { CatalogForNutrition } from "@gramstock/nutrition-contract/ports";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";

export async function fruitAndVegetables(catalog: CatalogForNutrition, context: RequestContext): Promise<ReadonlySet<FoodId>> {
  const found = new Set<FoodId>();
  for (const { food } of (await catalog.listFoods(context)).filter((view) => view.food.special !== null)) {
    found.add(food.id);
    for (const member of await catalog.descendants(context, { id: food.id })) {
      found.add(member.food.id);
    }
  }
  return found;
}
