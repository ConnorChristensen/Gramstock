"use client";
// A template's page with what it shows of other modules, which recipes can't import: the catalog's form and stock's details of a
// food, the planner's "Add to plan" and nutrition's card.
// Not called `template.tsx`: Next.js wraps a folder's pages in a file of that name.
import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { TemplateNutritionCard } from "@gramstock/nutrition-ui/template-card";
import { AddToPlanLink } from "@gramstock/planner-ui/add-to-plan-link";
import type { Locale } from "@gramstock/recipes-ui/messages";
import { RecipeOfFoodLink } from "@gramstock/recipes-ui/recipe-of-food-link";
import { TemplatePage } from "@gramstock/recipes-ui/template-page";
import { FoodStock } from "@gramstock/stock-ui/food-stock";

export function Template(props: { locale: Locale; templateId: string }) {
  return (
    <TemplatePage
      locale={props.locale}
      templateId={props.templateId}
      action={<AddToPlanLink locale={props.locale} templateId={props.templateId} />}
      nutrition={(times, open) => <TemplateNutritionCard locale={props.locale} templateId={props.templateId} times={times} onOpenFood={open} />}
      food={(id) => <FoodForm locale={props.locale} foodId={id} embedded recipeLink={<RecipeOfFoodLink locale={props.locale} foodId={id} />} />}
      stock={(id) => <FoodStock locale={props.locale} foodId={id} />}
    />
  );
}
