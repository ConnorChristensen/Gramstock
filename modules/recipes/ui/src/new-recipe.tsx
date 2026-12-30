"use client";
// How a new recipe is started: by pasting it or in an empty form, and, where the shell has one, another way first.
import { ClipboardPaste, PenLine } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { ChoiceCard } from "@gramstock/ui/components/choice-card";
import { BackLink, PAGE } from "./editor-parts.tsx";
import { recipesMessages, type Locale } from "./messages.ts";

export function NewRecipeChoice(props: { locale: Locale; first?: ReactNode }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  return (
    <section className={PAGE}>
      <div className="flex flex-col gap-1">
        <BackLink href="/recipes">{t("title")}</BackLink>
        <h1 className="text-2xl font-semibold">{t("title_new")}</h1>
        <p className="text-sm text-muted-foreground">{t("new_lead")}</p>
      </div>
      <div className="flex max-w-2xl flex-col gap-3">
        {props.first}
        <ChoiceCard href="/recipes/import" icon={<ClipboardPaste className="size-5" />} title={t("choose_paste")} body={t("choose_paste_body")} />
        <ChoiceCard href="/recipes/new/empty" icon={<PenLine className="size-5" />} title={t("choose_empty")} body={t("choose_empty_body")} />
      </div>
    </section>
  );
}
