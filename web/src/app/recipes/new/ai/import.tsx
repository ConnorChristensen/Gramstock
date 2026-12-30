"use client";
// K7: the link or text goes to the AI helpers, and what they read opens the recipe form. The shell holds both, so that
// going back finds what was given still there.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AiRecipeImport, NOTHING_GIVEN, type Source } from "@gramstock/ai-ui/recipe-import";
import type { ImportedRecipe } from "@gramstock/recipes-ui/imported";
import { RecipeEditor } from "@gramstock/recipes-ui/recipe-editor";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function AiImport(props: { locale: Locale }) {
  const router = useRouter();
  const [given, setGiven] = useState(NOTHING_GIVEN);
  const [read, setRead] = useState<{ recipe: ImportedRecipe; source: Source } | null>(null);
  if (read === null) {
    return <AiRecipeImport locale={props.locale} given={given} onGiven={setGiven} onRead={(recipe, source) => { setRead({ recipe, source }); }} />;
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
