"use client";
// The editor with where it leads: the shell owns the addresses, so it moves on after a save or a delete.
import { useRouter } from "next/navigation";
import { RecipeEditor } from "@gramstock/recipes-ui/recipe-editor";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Editor(props: { locale: Locale; recipeId?: string }) {
  const router = useRouter();
  return <RecipeEditor locale={props.locale} recipeId={props.recipeId} onSaved={(id) => { router.push(`/recipes/${id}`); }} onDeleted={() => { router.push("/recipes"); }} />;
}
