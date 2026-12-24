"use client";
// The way from a dish's food form back to its recipe (E5a). The food form is the catalog's, which knows nothing of recipes,
// so the shell puts this in it.
import { useQuery } from "@tanstack/react-query";
import { FoodId } from "@gramstock/shared/ids";
import { useRecipesApi } from "./api.tsx";
import { recipesMessages, type Locale } from "./messages.ts";

export function RecipeOfFoodLink(props: { locale: Locale; foodId: string }) {
  const id = FoodId.safeParse(props.foodId);
  return id.success ? <Link locale={props.locale} foodId={id.data} /> : null;
}

function Link(props: { locale: Locale; foodId: FoodId }) {
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.recipeOfFood.queryOptions({ input: { food_id: props.foodId } }));
  return recipe.data === undefined || recipe.data === null ? null : (
    <a href={`/recipes/${recipe.data.id}`} className="w-fit py-1 text-sm underline">{recipesMessages(props.locale)("open_recipe")}</a>
  );
}
