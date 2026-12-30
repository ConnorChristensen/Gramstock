"use client";
// The editor with where it leads: the shell owns the addresses, so it moves on after a save or a delete. Opened from
// a planned meal's Cook (E9a), the save that converts the recipe goes back to that meal.
import { useRouter } from "next/navigation";
import { RecipeEditor } from "@gramstock/recipes-ui/recipe-editor";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Editor(props: { locale: Locale; recipeId?: string; meal?: { entry: string; date: string } | null }) {
  const router = useRouter();
  const meal = props.meal ?? null;
  const saved = (id: string, unconverted: boolean) => {
    router.push(meal === null || unconverted ? `/recipes/${id}` : `/plan?${new URLSearchParams({ date: meal.date, meal: meal.entry }).toString()}`);
  };
  return <RecipeEditor locale={props.locale} recipeId={props.recipeId} onSaved={saved} onDeleted={() => { router.push("/recipes"); }} />;
}
