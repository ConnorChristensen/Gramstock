"use client";
// "Log a meal" (F15), for another screen's header.
import { Utensils } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@gramstock/ui/components/button";
import { recipesMessages, type Locale } from "./messages.ts";

export function LogMealLink(props: { locale: Locale }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  return (
    <Button asChild variant="outline" className="h-11 px-4">
      <a href="/log">
        <Utensils className="size-4" aria-hidden="true" />
        {t("log_title")}
      </a>
    </Button>
  );
}
