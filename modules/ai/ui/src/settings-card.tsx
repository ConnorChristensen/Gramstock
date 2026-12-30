"use client";
// K: the household's "AI helpers" card: the switch, who answers, and what leaves the server. Only an organiser changes it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useAiApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { aiMessages, type Locale } from "./messages.ts";

const CARD = "flex flex-col gap-3 rounded-xl border p-4";

export function AiSettingsCard(props: { locale: Locale }) {
  const t = useMemo(() => aiMessages(props.locale), [props.locale]);
  const api = useAiApi();
  const queryClient = useQueryClient();
  const settings = useQuery(api.ai.getSettings.queryOptions());
  const me = useQuery(api.identity.getMe.queryOptions());
  // As it was when the card opened: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof settings.data>(undefined);
  if (opened === undefined && settings.data !== undefined) {
    setOpened(settings.data);
  }
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.ai.updateSettings.mutationOptions({
      onSuccess: async (result) => {
        setOpened(result);
        setChosen(null);
        setFailure(null);
        setSaved(true);
        await queryClient.invalidateQueries({ queryKey: api.ai.key() });
      },
      onError: (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
      },
    }),
  );
  if (settings.data === undefined || opened === undefined || me.data === undefined) {
    return (
      <section className={CARD}>
        <h2 className="font-semibold">{t("settings_title")}</h2>
        {settings.isError || me.isError ? (
          <>
            <Alert variant="destructive">
              <AlertDescription>{t("load_failed")}</AlertDescription>
            </Alert>
            <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void settings.refetch(); void me.refetch(); }}>{t("retry")}</Button>
          </>
        ) : (
          <div role="status">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-24 w-full" />
          </div>
        )}
      </section>
    );
  }
  const organiser = me.data.role === "owner";
  const enabled = chosen ?? opened.enabled;
  const { provider } = settings.data;
  return (
    <form
      className={CARD}
      noValidate
      aria-label={t("settings_title")}
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        save.mutate({ enabled, expected_updated_at: opened.updated_at });
      }}
    >
      <h2 className="font-semibold">{t("settings_title")}</h2>
      <p className="text-sm text-muted-foreground">{t("settings_lead")}</p>
      {settings.data.updated_at === opened.updated_at ? null : (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p>{t("changed_since_opened")}</p>
              <div>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { setOpened(settings.data); setChosen(null); setFailure(null); }}>{t("reload")}</Button>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      )}
      <label className="flex min-h-11 items-center gap-2 md:min-h-8">
        <input type="checkbox" className="size-4" checked={enabled} disabled={!organiser} onChange={(event) => { setChosen(event.target.checked); setSaved(false); }} />
        {t("settings_switch")}
      </label>
      <p className="text-sm">{provider === null ? t("settings_no_provider") : t("settings_provider", { provider: provider.name, model: provider.model })}</p>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <h3 className="font-medium text-foreground">{t("settings_sent_title")}</h3>
        <p>{t("settings_sent")}</p>
        <p>{t("settings_not_sent")}</p>
        <p>{t("settings_reveals")}</p>
        <p>{t("settings_kept")}</p>
        {provider?.name === "Anthropic" ? <p>{t("settings_retention_anthropic")}</p> : null}
      </div>
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      {organiser ? (
        <div className="flex items-center justify-end gap-3">
          <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
            {saved ? (
              <>
                <Check className="size-4" aria-hidden="true" />
                {t("saved")}
              </>
            ) : null}
          </span>
          <Button type="submit" variant="outline" className="h-11 px-4" disabled={save.isPending}>{t(save.isPending ? "saving" : "save")}</Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("settings_organiser_only")}</p>
      )}
    </form>
  );
}
