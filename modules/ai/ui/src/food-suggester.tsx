"use client";
// K6: foods for pasted recipe lines, from the household's AI provider. A shell gives this to the recipe editor, which
// states what it needs of it: recipes and ai don't know each other.
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { MAX_SUGGESTION_LINE, MAX_SUGGESTION_LINES } from "@gramstock/ai-contract/inputs";
import type { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { useAiApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { aiMessages, type AiMessages, type Locale } from "./messages.ts";

export function useFoodSuggester(locale: Locale) {
  const t = useMemo(() => aiMessages(locale), [locale]);
  const api = useAiApi();
  const settings = useQuery(api.ai.getSettings.queryOptions());
  const provider = settings.data?.enabled === true ? settings.data.provider : null;
  return {
    /** AI is on and a provider is set up. */
    on: provider !== null,
    suggest: async (lines: readonly string[]): Promise<(FoodId | null)[]> => {
      const found: (FoodId | null)[] = [];
      for (let start = 0; start < lines.length; start += MAX_SUGGESTION_LINES) {
        const chunk = lines.slice(start, start + MAX_SUGGESTION_LINES).map((line) => line.slice(0, MAX_SUGGESTION_LINE));
        const answer = await api.ai.suggestFoods.call({ lines: chunk });
        found.push(...answer.suggestions.map((suggestion) => suggestion.food_id));
      }
      return found;
    },
    explain: (error: unknown): string => errorMessage(t, error),
    disclosure: (lines: readonly string[]): ReactNode => (provider === null ? null : <WhatIsSent t={t} provider={provider.name} lines={lines} />),
  };
}

/** "What will be sent": the exact lines and category names, as the server would send them. */
function WhatIsSent(props: { t: AiMessages; provider: string; lines: readonly string[] }) {
  const { t } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="link" className="h-11 px-2 md:h-9" onClick={() => { setOpen(true); }}>
        {t("preview_open")}
      </Button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent closeLabel={t("close")} aria-describedby={undefined} className="max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="pe-8">{t("preview_title")}</DialogTitle>
            </DialogHeader>
            <Preview t={t} provider={props.provider} lines={props.lines} />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function Preview(props: { t: AiMessages; provider: string; lines: readonly string[] }) {
  const { t } = props;
  const api = useAiApi();
  const lines = props.lines.slice(0, MAX_SUGGESTION_LINES).map((line) => line.slice(0, MAX_SUGGESTION_LINE));
  const preview = useQuery(api.ai.previewSuggestions.queryOptions({ input: { lines } }));
  if (preview.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(t, preview.error)}</AlertDescription>
      </Alert>
    );
  }
  if (preview.data === undefined) {
    return <p role="status">{t("loading")}</p>;
  }
  if (preview.data.lines.length === 0) {
    return <p>{t("preview_nothing")}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("preview_lead", { provider: props.provider })}</p>
      <h3 className="font-medium">{t("preview_lines", { count: preview.data.lines.length })}</h3>
      <ul className="flex list-disc flex-col gap-1 ps-5">
        {preview.data.lines.map((line, index) => (
          <li key={index} className="break-words" dir="auto">{line}</li>
        ))}
      </ul>
      <h3 className="font-medium">{t("preview_categories", { count: preview.data.categories.length })}</h3>
      <ol className="list-inside list-decimal text-sm sm:columns-2">
        {preview.data.categories.map((name, index) => (
          <li key={index} dir="auto">{name}</li>
        ))}
      </ol>
    </div>
  );
}
