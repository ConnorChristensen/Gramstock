"use client";
// K7: the text goes to the AI helpers, and what they read opens the recipe form. The shell holds both, so that going
// back finds the text still there.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AiRecipeImport } from "@gramstock/ai-ui/recipe-import";
import type { ImportedRecipe } from "@gramstock/recipes-ui/imported";
import { RecipeEditor } from "@gramstock/recipes-ui/recipe-editor";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function AiImport(props: { locale: Locale }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [read, setRead] = useState<{ recipe: ImportedRecipe; text: string } | null>(null);
  if (read === null) {
    return <AiRecipeImport locale={props.locale} text={text} onText={setText} onRead={(recipe) => { setRead({ recipe, text }); }} />;
  }
  return (
    <RecipeEditor
      locale={props.locale}
      imported={{ ...read, onBack: () => { setRead(null); } }}
      onSaved={(id) => { router.push(`/recipes/${id}`); }}
      onDeleted={() => { router.push("/recipes"); }}
    />
  );
}
