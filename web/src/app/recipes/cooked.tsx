"use client";
// The cook confirmation, going back to the recipe's page once saved.
import { useRouter } from "next/navigation";
import { CookConfirmation } from "@gramstock/recipes-ui/cook-confirmation";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Cooked(props: { locale: Locale; recipeId: string; make: string | null }) {
  const router = useRouter();
  return <CookConfirmation locale={props.locale} recipeId={props.recipeId} make={props.make} onSaved={(id) => { router.push(`/recipes/${id}`); }} />;
}
