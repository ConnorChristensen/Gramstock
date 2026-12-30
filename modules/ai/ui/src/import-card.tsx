"use client";
// K7: "Import with AI" among the ways to start a recipe. With AI off or no provider set up, it isn't shown.
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useMemo } from "react";
import { ChoiceCard } from "@gramstock/ui/components/choice-card";
import { useAiApi } from "./api.tsx";
import { aiMessages, type Locale } from "./messages.ts";

export function AiImportCard(props: { locale: Locale; href: string }) {
  const t = useMemo(() => aiMessages(props.locale), [props.locale]);
  const api = useAiApi();
  const settings = useQuery(api.ai.getSettings.queryOptions());
  return settings.data?.enabled === true && settings.data.provider !== null ? <ChoiceCard href={props.href} icon={<Sparkles className="size-5" />} title={t("import_title")} body={t("import_card")} /> : null;
}
