"use client";
// The ways to start a recipe: the shell puts the AI helpers' one among those of recipes, as neither module knows the other's screens.
import { AiImportCard } from "@gramstock/ai-ui/import-card";
import { NewRecipeChoice } from "@gramstock/recipes-ui/new-recipe";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function NewRecipe(props: { locale: Locale }) {
  return <NewRecipeChoice locale={props.locale} first={<AiImportCard locale={props.locale} href="/recipes/new/ai" />} />;
}
