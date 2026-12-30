"use client";
// A recipe's page with what it shows of other modules, which recipes can't import: the catalog's form and stock's details of a
// food, the planner's "Add to plan" and nutrition's card.
import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { RecipeNutritionCard } from "@gramstock/nutrition-ui/recipe-card";
import { AddToPlanLink } from "@gramstock/planner-ui/add-to-plan-link";
import { RecipeOfFoodLink } from "@gramstock/recipes-ui/recipe-of-food-link";
import { RecipePage } from "@gramstock/recipes-ui/recipe-page";
import type { Locale } from "@gramstock/recipes-ui/messages";
import { FoodStock } from "@gramstock/stock-ui/food-stock";

export function Recipe(props: { locale: Locale; recipeId: string }) {
  return (
    <RecipePage
      locale={props.locale}
      recipeId={props.recipeId}
      action={<AddToPlanLink locale={props.locale} recipeId={props.recipeId} />}
      nutrition={(open, madeG) => <RecipeNutritionCard locale={props.locale} recipeId={props.recipeId} madeG={madeG} onOpenFood={open} />}
      food={(id) => <FoodForm locale={props.locale} foodId={id} embedded recipeLink={<RecipeOfFoodLink locale={props.locale} foodId={id} />} />}
      stock={(id) => <FoodStock locale={props.locale} foodId={id} />}
    />
  );
}
