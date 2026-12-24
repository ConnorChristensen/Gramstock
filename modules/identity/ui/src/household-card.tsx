"use client";
// The "Household" card of the household settings (A2): its name and time zone. Only an organiser changes them.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { Input } from "@gramstock/ui/components/input";
import { useIdentityApi } from "./api.tsx";
import { cardClass, ChangedSinceOpened, Failure, PendingCard, SaveLine } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { identityMessages, type Locale } from "./messages.ts";

/** Every zone the platform knows, and the household's own if it knows it only by another name (such as `Etc/GMT+12`). */
function zonesWith(current: string): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes(current) ? zones : [current, ...zones];
}

export function HouseholdCard(props: { locale: Locale }) {
  const t = useMemo(() => identityMessages(props.locale), [props.locale]);
  const api = useIdentityApi();
  const queryClient = useQueryClient();
  const id = useId();
  const household = useQuery(api.identity.getHousehold.queryOptions());
  const me = useQuery(api.identity.getMe.queryOptions());
  // The household as it was when the card opened: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof household.data>(undefined);
  if (opened === undefined && household.data !== undefined) {
    setOpened(household.data);
  }
  const [name, setName] = useState<string | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const forget = () => {
    setName(null);
    setZone(null);
    setFailure(null);
  };
  const save = useMutation(
    api.identity.updateHousehold.mutationOptions({
      onSuccess: async (result) => {
        setOpened(result);
        forget();
        setSaved(true);
        await queryClient.invalidateQueries({ queryKey: api.identity.key() });
      },
      onError: (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
      },
    }),
  );
  if (household.data === undefined || opened === undefined || me.data === undefined) {
    return <PendingCard t={t} title={t("household_title")} failed={household.isError || me.isError} retry={() => { void household.refetch(); void me.refetch(); }} />;
  }
  const organiser = me.data.role === "owner";
  const typed = name ?? opened.name;
  const chosen = zone ?? opened.time_zone;
  const named = typed.trim() !== "";
  return (
    <form
      className={cardClass}
      noValidate
      aria-label={t("household_title")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!named) {
          return;
        }
        setSaved(false);
        save.mutate({ name: typed, time_zone: chosen, expected_updated_at: opened.updated_at });
      }}
    >
      <h2 className="font-semibold">{t("household_title")}</h2>
      {household.data.updated_at === opened.updated_at ? null : <ChangedSinceOpened t={t} reload={() => { setOpened(household.data); forget(); }} />}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">{t("name_label")}</label>
        <Input id={`${id}-name`} dir="auto" className="max-md:h-11" maxLength={60} disabled={!organiser} aria-invalid={!named} value={typed} onChange={(event) => { setName(event.target.value); setSaved(false); }} />
        {named ? null : <p role="alert" className="text-sm text-destructive">{t("name_missing")}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-zone`} className="text-sm font-medium">{t("time_zone_label")}</label>
        <select
          id={`${id}-zone`}
          dir="ltr"
          className="h-8 w-full rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 max-md:h-11 md:text-sm"
          aria-describedby={`${id}-hint`}
          disabled={!organiser}
          value={chosen}
          onChange={(event) => { setZone(event.target.value); setSaved(false); }}
        >
          {zonesWith(chosen).map((option) => (
            <option key={option} value={option}>{option}</option>
          ))}
        </select>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("time_zone_hint")}</p>
      </div>
      {failure === null ? null : <Failure>{failure}</Failure>}
      {organiser ? <SaveLine t={t} saved={saved} saving={save.isPending} disabled={!named} /> : null}
    </form>
  );
}
