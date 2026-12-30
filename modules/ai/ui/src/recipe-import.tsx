"use client";
// K7: the screen a recipe's text is given to AI on. It stores nothing: what was read is handed to the shell, which
// opens the recipe form with it.
import { ChevronLeft, LoaderCircle } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ORPCError } from "@orpc/client";
import { AiError } from "@gramstock/ai-contract/errors";
import type { RecipeImport } from "@gramstock/ai-contract/inputs";
import { MAX_PASTE } from "@gramstock/recipes-contract/inputs";
import { Alert, AlertDescription, AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useAiApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { aiMessages, type Locale } from "./messages.ts";

export function AiRecipeImport(props: { locale: Locale; text: string; onText: (text: string) => void; onRead: (recipe: RecipeImport) => void }) {
  const { text } = props;
  const t = useMemo(() => aiMessages(props.locale), [props.locale]);
  const api = useAiApi();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // The call under way, which Stop and leaving the screen end.
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => { call.current?.abort(); }, []);
  const empty = text.trim() === "";
  const read = async () => {
    const stop = new AbortController();
    call.current = stop;
    setBusy(true);
    setFailure(null);
    try {
      const recipe = await api.ai.importRecipe.call({ text }, { signal: stop.signal });
      if (!stop.signal.aborted) {
        props.onRead(recipe);
      }
    } catch (error) {
      if (!stop.signal.aborted) {
        setFailure(error);
      }
    } finally {
      if (call.current === stop) {
        setBusy(false);
      }
    }
  };
  const refusal = failure instanceof ORPCError ? AiError.safeParse(failure.data) : null;
  const none = refusal?.success === true && refusal.data.code === "ai_no_recipe";
  return (
    <form
      noValidate
      className="flex min-h-full flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && !busy) {
          void read();
        }
      }}
    >
      <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4 md:p-6">
        <div className="flex flex-col gap-1">
          <a href="/recipes/new" className="inline-flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground">
            <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("import_back")}
          </a>
          <h1 className="text-2xl font-semibold">{t("import_title")}</h1>
          <p className="text-sm text-muted-foreground">{t("import_lead")}</p>
          <p className="text-sm text-muted-foreground">{t("required_note")}</p>
        </div>
        {failure === null ? null : (
          <Alert variant="destructive">
            <AlertTitle>{t(none ? "import_none_title" : "import_failed_title")}</AlertTitle>
            <AlertDescription>{errorMessage(t, failure)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-1.5 text-sm">
          <label htmlFor={`${id}-text`} className="font-medium">
            {t("import_text_label")}
            <span aria-hidden="true" className="text-destructive">{" *"}</span>
          </label>
          <span id={`${id}-hint`} className="text-muted-foreground">{t("import_text_hint")}</span>
          <textarea
            id={`${id}-text`}
            className="w-full resize-y rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
            rows={14}
            maxLength={MAX_PASTE}
            dir="auto"
            autoFocus
            aria-required="true"
            aria-describedby={`${id}-hint`}
            readOnly={busy}
            value={text}
            onChange={(event) => { props.onText(event.target.value); setFailure(null); }}
          />
        </div>
        <div role="status">
          {busy ? (
            <div className="flex gap-3 rounded-lg border p-3 text-sm">
              <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <div>
                <p className="font-medium">{t("import_working_title")}</p>
                <p className="text-muted-foreground">{t("import_working_body")}</p>
              </div>
            </div>
          ) : null}
        </div>
      </section>
      <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3 md:bottom-0 md:px-6">
        <p className="me-auto text-sm text-muted-foreground">{t(busy ? "import_working_note" : empty ? "import_empty_note" : "import_note")}</p>
        <div className="ms-auto flex gap-2">
          {busy ? (
            <Button key="stop" type="button" variant="outline" className="h-11 px-4" onClick={() => { call.current?.abort(); setBusy(false); }}>{t("import_stop")}</Button>
          ) : (
            <Button key="cancel" asChild variant="outline" className="h-11 px-4">
              <a href="/recipes">{t("cancel")}</a>
            </Button>
          )}
          <Button type="submit" className="h-11 px-5" disabled={empty || busy}>{t("import_submit")}</Button>
        </div>
      </div>
    </form>
  );
}
