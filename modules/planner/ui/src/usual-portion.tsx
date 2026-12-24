"use client";
// A person's usual portion, in their row of the Members card (F3): the grams a new meal starts them at. An organiser
// sets it; no number is built in, and an empty box means none.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import type { PersonId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { usePlannerApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { GRAM, numberText, typedAmount } from "./format.ts";
import { plannerMessages, type Locale } from "./messages.ts";

export function UsualPortionField(props: { locale: Locale; personId: PersonId; name: string }) {
  const { locale, personId } = props;
  const t = useMemo(() => plannerMessages(locale), [locale]);
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const id = useId();
  const portions = useQuery(api.planner.listUsualPortions.queryOptions());
  const me = useQuery(api.identity.getMe.queryOptions());
  const [typed, setTyped] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const save = useMutation(
    api.planner.setUsualPortion.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
        setTyped(null);
        setFailure(null);
      },
      onError: async (error) => {
        setFailure(errorMessage(t, error));
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      },
    }),
  );
  const found = portions.data?.find((row) => row.person_id === personId);
  if (portions.data === undefined || me.data === undefined) {
    return null;
  }
  const organiser = me.data.role === "owner";
  const text = typed ?? numberText(found?.grams ?? null, locale);
  return (
    <form
      className="flex flex-wrap items-center gap-2 pb-2 ps-11"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const grams = text.trim() === "" ? null : typedAmount(text);
        if (text.trim() !== "" && (grams === null || grams === 0)) {
          setFailure(t("usual_invalid"));
          return;
        }
        save.mutate({ person_id: personId, grams, expected_updated_at: found?.updated_at ?? null });
      }}
    >
      <label htmlFor={id} className="text-sm text-muted-foreground">
        <span aria-hidden="true">{t("usual_short")}</span>
        <span className="sr-only">{t("usual_label", { name: props.name })}</span>
      </label>
      <span className="flex items-center gap-1">
        <Input id={id} inputMode="decimal" className="w-20 text-end max-md:h-11" disabled={!organiser} value={text} onChange={(event) => { setTyped(event.target.value); setFailure(null); }} />
        <span className="text-sm text-muted-foreground" aria-hidden="true">{GRAM}</span>
      </span>
      {organiser && typed !== null ? <Button type="submit" variant="outline" className="h-11 px-4" disabled={save.isPending}>{t("save")}</Button> : null}
      {failure === null ? null : <p role="alert" className="w-full text-sm text-destructive">{failure}</p>}
    </form>
  );
}
