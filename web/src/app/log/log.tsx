"use client";
// "Log a meal": the recipes module's page, given the plan, which is the planner's and which recipes can't import.
// Saved, it goes to the meal on the plan, or to the recipe when nothing is on it.
import { useRouter } from "next/navigation";
import { LogPlan } from "@gramstock/planner-ui/log-plan";
import { LogMeal } from "@gramstock/recipes-ui/log-meal";
import type { Locale } from "@gramstock/recipes-ui/messages";

export function Log(props: { locale: Locale; recipeId: string | null; templateId: string | null; make: string | null; meal: { entry: string; date: string } | null }) {
  const router = useRouter();
  return (
    <LogPlan locale={props.locale} meal={props.meal}>
      {(plan) => (
        <LogMeal
          locale={props.locale}
          recipeId={props.recipeId}
          templateId={props.templateId}
          make={props.make}
          entryId={props.meal?.entry ?? null}
          plan={plan}
          onSaved={(id, day) => { router.push(day === null ? `/recipes/${id}` : `/plan?date=${encodeURIComponent(day)}`); }}
        />
      )}
    </LogPlan>
  );
}
