"use client";
// "Open the week plan", beside Home's title. A phone has Plan in its bar, so it is left out there.
import { CalendarDays } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@gramstock/ui/components/button";
import { plannerMessages, type Locale } from "./messages.ts";

export function WeekPlanLink(props: { locale: Locale }) {
  const t = useMemo(() => plannerMessages(props.locale), [props.locale]);
  return (
    <Button asChild variant="outline" className="h-11 px-4 max-md:hidden">
      <a href="/plan">
        <CalendarDays className="size-4" aria-hidden="true" />
        {t("open_week_plan")}
      </a>
    </Button>
  );
}
