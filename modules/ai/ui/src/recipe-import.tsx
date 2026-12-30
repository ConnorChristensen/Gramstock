"use client";
// K7: the screen a recipe's link or text is given to AI on. It stores nothing: what was read is handed to the shell, which
// opens the recipe form with it.
import { ChevronLeft, LoaderCircle } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ORPCError } from "@orpc/client";
import { AiError } from "@gramstock/ai-contract/errors";
import type { RecipeImport } from "@gramstock/ai-contract/inputs";
import { MAX_LINK, MAX_PASTE, RecipeLink } from "@gramstock/recipes-contract/inputs";
import { Alert, AlertDescription, AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useAiApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { aiMessages, type Locale } from "./messages.ts";

/** What the person has given so far: both boxes are kept, so switching between them loses nothing. */
export interface Given {
  readonly from: "link" | "text";
  readonly url: string;
  readonly text: string;
}

export const NOTHING_GIVEN: Given = { from: "link", url: "", text: "" };

/** What was read from: the link or the text. */
export type Source = { readonly url: string } | { readonly text: string };

export function AiRecipeImport(props: { locale: Locale; given: Given; onGiven: (given: Given) => void; onRead: (recipe: RecipeImport, source: Source) => void }) {
  const { given } = props;
  const link = given.from === "link";
  const t = useMemo(() => aiMessages(props.locale), [props.locale]);
  const api = useAiApi();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // The call under way, which Stop and leaving the screen end.
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => { call.current?.abort(); }, []);
  const empty = (link ? given.url : given.text).trim() === "";
  const parsedUrl = RecipeLink.safeParse(given.url);
  const badUrl = link && !empty && !parsedUrl.success;
  const ready = !empty && !badUrl;
  const change = (patch: Partial<Given>) => {
    props.onGiven({ ...given, ...patch });
    setFailure(null);
  };
  const read = async () => {
    const source: Source = link ? { url: parsedUrl.data ?? "" } : { text: given.text };
    const stop = new AbortController();
    call.current = stop;
    setBusy(true);
    setFailure(null);
    try {
      const recipe = await api.ai.importRecipe.call(source, { signal: stop.signal });
      if (!stop.signal.aborted) {
        props.onRead(recipe, source);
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
  const code = refusal?.success === true ? refusal.data.code : null;
  const failureTitle = code === "ai_no_recipe" ? "import_none_title" : code === "ai_page_unreadable" ? "import_unreadable_title" : "import_failed_title";
  return (
    <form
      noValidate
      className="flex min-h-full flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !busy) {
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
            <AlertTitle>{t(failureTitle)}</AlertTitle>
            <AlertDescription>
              <p>{link && code === "ai_no_recipe" ? t("error_ai_no_recipe_link") : errorMessage(t, failure)}</p>
              {link ? <Button type="button" variant="outline" className="mt-2 h-11 px-4 text-foreground" onClick={() => { change({ from: "text" }); }}>{t("import_paste_instead")}</Button> : null}
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-1.5 text-sm">
          <span id={`${id}-from`} className="font-medium">
            {t("import_from_label")}
            <span aria-hidden="true" className="text-destructive">{" *"}</span>
          </span>
          <div role="group" aria-labelledby={`${id}-from`} className="inline-flex w-fit rounded-lg bg-muted p-[3px]">
            {(["link", "text"] as const).map((from) => (
              <button
                key={from}
                type="button"
                aria-pressed={given.from === from}
                disabled={busy}
                className="min-h-11 rounded-md px-4 font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm md:min-h-8"
                onClick={() => { change({ from }); }}
              >
                {t(from === "link" ? "import_from_link" : "import_from_text")}
              </button>
            ))}
          </div>
        </div>
        {link ? (
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor={`${id}-url`} className="font-medium">
              {t("import_link_label")}
              <span aria-hidden="true" className="text-destructive">{" *"}</span>
            </label>
            <Input
              id={`${id}-url`}
              type="url"
              inputMode="url"
              autoComplete="off"
              autoFocus
              className="h-11"
              dir="ltr"
              maxLength={MAX_LINK}
              placeholder="https://"
              aria-required="true"
              aria-invalid={badUrl}
              aria-describedby={`${id}-hint`}
              readOnly={busy}
              value={given.url}
              onChange={(event) => { change({ url: event.target.value }); }}
            />
            <p id={`${id}-hint`} aria-live="polite" className={badUrl ? "text-destructive" : "text-muted-foreground"}>{t(badUrl ? "import_link_bad" : "import_link_hint")}</p>
          </div>
        ) : (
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
              value={given.text}
              onChange={(event) => { change({ text: event.target.value }); }}
            />
          </div>
        )}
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
        <p className="me-auto text-sm text-muted-foreground">{t(busy ? "import_working_note" : empty ? (link ? "import_empty_link_note" : "import_empty_note") : badUrl ? "import_bad_link_note" : "import_note")}</p>
        <div className="ms-auto flex gap-2">
          {busy ? (
            <Button key="stop" type="button" variant="outline" className="h-11 px-4" onClick={() => { call.current?.abort(); setBusy(false); }}>{t("import_stop")}</Button>
          ) : (
            <Button key="cancel" asChild variant="outline" className="h-11 px-4">
              <a href="/recipes">{t("cancel")}</a>
            </Button>
          )}
          <Button type="submit" className="h-11 px-5" disabled={!ready || busy}>{t("import_submit")}</Button>
        </div>
      </div>
    </form>
  );
}
