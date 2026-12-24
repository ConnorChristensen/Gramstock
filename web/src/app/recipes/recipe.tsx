"use client";
// A recipe's page with what it shows of a food: the catalog's form and stock's details, which the recipes module can't import.
import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { RecipeOfFoodLink } from "@gramstock/recipes-ui/recipe-of-food-link";
import { RecipePage } from "@gramstock/recipes-ui/recipe-page";
import type { Locale } from "@gramstock/recipes-ui/messages";
import { FoodStock } from "@gramstock/stock-ui/food-stock";

export function Recipe(props: { locale: Locale; recipeId: string }) {
  return (
    <RecipePage
      locale={props.locale}
      recipeId={props.recipeId}
      food={(id) => <FoodForm locale={props.locale} foodId={id} embedded recipeLink={<RecipeOfFoodLink locale={props.locale} foodId={id} />} />}
      stock={(id) => <FoodStock locale={props.locale} foodId={id} />}
    />
  );
}
