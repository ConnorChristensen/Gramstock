import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { RecipeOfFoodLink } from "@gramstock/recipes-ui/recipe-of-food-link";
import { requestLocale } from "../../../locale.ts";

// The form reads what it needs in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const locale = await requestLocale();
  return <FoodForm locale={locale} foodId={id} recipeLink={<RecipeOfFoodLink locale={locale} foodId={id} />} />;
}
