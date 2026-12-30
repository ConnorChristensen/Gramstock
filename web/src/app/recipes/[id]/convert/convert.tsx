"use client";
// The Convert page with where it leads: the shell owns the addresses, so it goes on to cook mode once saved (E9c).
import { useRouter } from "next/navigation";
import { ConvertPage } from "@gramstock/recipes-ui/convert";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Convert(props: { locale: Locale; recipeId: string; carry: string }) {
  const router = useRouter();
  return <ConvertPage locale={props.locale} recipeId={props.recipeId} onCook={(id) => { router.push(`/recipes/${id}/cook${props.carry === "" ? "" : `?${props.carry}`}`); }} />;
}
