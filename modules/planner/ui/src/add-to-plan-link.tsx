"use client";
// "Add to plan" on a recipe's or a template's page: it opens the plan with it already chosen.
import { CalendarDays } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@gramstock/ui/components/button";
import { plannerMessages, type Locale } from "./messages.ts";

/** On a template's page it is the main button: planning is how a template is used. */
export function AddToPlanLink(props: { locale: Locale } & ({ recipeId: string } | { templateId: string })) {
  const t = useMemo(() => plannerMessages(props.locale), [props.locale]);
  const [variant, query] = "templateId" in props ? (["default", `template=${encodeURIComponent(props.templateId)}`] as const) : (["outline", `add=${encodeURIComponent(props.recipeId)}`] as const);
  return (
    <Button asChild variant={variant} className="h-11 px-4">
      <a href={`/plan?${query}`}>
        <CalendarDays className="size-4" aria-hidden="true" />
        {t("add_to_plan")}
      </a>
    </Button>
  );
}
