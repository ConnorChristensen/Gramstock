"use client";
// "Add to plan" on a recipe's page: it opens the plan with the recipe already chosen.
import { CalendarDays } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@gramstock/ui/components/button";
import { plannerMessages, type Locale } from "./messages.ts";

export function AddToPlanLink(props: { locale: Locale; recipeId: string }) {
  const t = useMemo(() => plannerMessages(props.locale), [props.locale]);
  return (
    <Button asChild variant="outline" className="h-11 px-4">
      <a href={`/plan?add=${encodeURIComponent(props.recipeId)}`}>
        <CalendarDays className="size-4" aria-hidden="true" />
        {t("add_to_plan")}
      </a>
    </Button>
  );
}
