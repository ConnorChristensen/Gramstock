"use client";
// The cook confirmation, going back to the recipe's page once saved; or, for a planned meal, to its week of the
// plan. The meal and who eats it are the planner's, which recipes can't import.
import { useRouter } from "next/navigation";
import { MealToCook } from "@gramstock/planner-ui/meal-to-cook";
import { CookConfirmation } from "@gramstock/recipes-ui/cook-confirmation";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Cooked(props: { locale: Locale; recipeId: string; make: string | null; meal: { entry: string; date: string } | null }) {
  const router = useRouter();
  const { meal } = props;
  if (meal === null) {
    return <CookConfirmation locale={props.locale} recipeId={props.recipeId} make={props.make} onSaved={(id) => { router.push(`/recipes/${id}`); }} />;
  }
  const back = `/plan?date=${encodeURIComponent(meal.date)}`;
  return (
    <MealToCook locale={props.locale} entryId={meal.entry} date={meal.date}>
      {(found) => <CookConfirmation locale={props.locale} recipeId={props.recipeId} make={props.make} meal={{ ...found, back }} onSaved={() => { router.push(back); }} />}
    </MealToCook>
  );
}
