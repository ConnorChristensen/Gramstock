"use client";
// The "First day of the week" card of the household settings (L4). Only an organiser changes it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { WeekDay } from "@gramstock/planner-contract/records";
import { usePlannerApi } from "./api.tsx";
import { cardClass, ChangedSinceOpened, Failure, PendingCard, SaveLine } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { weekdayName } from "./format.ts";
import { plannerMessages, type Locale } from "./messages.ts";

export function WeekStartCard(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => plannerMessages(locale), [locale]);
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const id = useId();
  const settings = useQuery(api.planner.getSettings.queryOptions());
  const me = useQuery(api.identity.getMe.queryOptions());
  // As it was when the card opened: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof settings.data>(undefined);
  if (opened === undefined && settings.data !== undefined) {
    setOpened(settings.data);
  }
  const [chosen, setChosen] = useState<WeekDay | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.planner.updateSettings.mutationOptions({
      onSuccess: async (result) => {
        setOpened(result);
        setChosen(null);
        setFailure(null);
        setSaved(true);
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      },
      onError: (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
      },
    }),
  );
  if (settings.data === undefined || opened === undefined || me.data === undefined) {
    return <PendingCard t={t} title={t("week_start_title")} failed={settings.isError || me.isError} retry={() => { void settings.refetch(); void me.refetch(); }} />;
  }
  const organiser = me.data.role === "owner";
  const day = chosen ?? opened.week_start;
  return (
    <form
      className={cardClass}
      noValidate
      aria-label={t("week_start_title")}
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        save.mutate({ week_start: day, expected_updated_at: opened.updated_at });
      }}
    >
      <h2 className="font-semibold">{t("week_start_title")}</h2>
      {settings.data.updated_at === opened.updated_at ? null : <ChangedSinceOpened t={t} reload={() => { setOpened(settings.data); setChosen(null); setFailure(null); }} />}
      <select
        id={id}
        aria-label={t("week_start_title")}
        aria-describedby={`${id}-hint`}
        className="h-8 w-full rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 max-md:h-11 md:text-sm"
        disabled={!organiser}
        value={day}
        onChange={(event) => { setChosen(WeekDay.parse(event.target.value)); setSaved(false); }}
      >
        {WeekDay.options.map((option) => (
          <option key={option} value={option}>{weekdayName(option, locale)}</option>
        ))}
      </select>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("week_start_hint")}</p>
      {failure === null ? null : <Failure>{failure}</Failure>}
      {organiser ? <SaveLine t={t} saved={saved} saving={save.isPending} disabled={false} /> : null}
    </form>
  );
}
