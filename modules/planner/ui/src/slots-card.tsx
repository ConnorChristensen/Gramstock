"use client";
// The "Meal slots" card of the household settings (F1): the rows of the week, saved whole. Only an organiser.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { MealSlotId, newId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { usePlannerApi } from "./api.tsx";
import { cardClass, ChangedSinceOpened, Failure, PendingCard, SaveLine } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { plannerMessages, type Locale } from "./messages.ts";

/** The most slots the planner takes. */
const MOST = 12;

interface Row {
  readonly id: MealSlotId;
  readonly name: string;
}

export function SlotsCard(props: { locale: Locale }) {
  const t = useMemo(() => plannerMessages(props.locale), [props.locale]);
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const slots = useQuery(api.planner.getSlots.queryOptions());
  const me = useQuery(api.identity.getMe.queryOptions());
  const [opened, setOpened] = useState<typeof slots.data>(undefined);
  if (opened === undefined && slots.data !== undefined) {
    setOpened(slots.data);
  }
  const [typed, setTyped] = useState<readonly Row[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.planner.updateSlots.mutationOptions({
      onSuccess: async (result) => {
        setOpened(result);
        setTyped(null);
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
  if (slots.data === undefined || opened === undefined || me.data === undefined) {
    return <PendingCard t={t} title={t("slots_title")} failed={slots.isError || me.isError} retry={() => { void slots.refetch(); void me.refetch(); }} />;
  }
  const organiser = me.data.role === "owner";
  const rows: readonly Row[] = typed ?? opened.slots;
  const named = rows.every((row) => row.name.trim() !== "");
  const change = (next: readonly Row[]) => {
    setTyped(next);
    setSaved(false);
  };
  const move = (from: number, to: number) => {
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };
  return (
    <form
      className={cardClass}
      noValidate
      aria-label={t("slots_title")}
      onSubmit={(event) => {
        event.preventDefault();
        if (named) {
          setSaved(false);
          save.mutate({ slots: rows.map(({ id, name }) => ({ id, name })), expected_updated_at: opened.updated_at });
        }
      }}
    >
      <h2 className="font-semibold">{t("slots_title")}</h2>
      <p className="text-sm text-muted-foreground">{t("slots_hint")}</p>
      {slots.data.updated_at === opened.updated_at ? null : <ChangedSinceOpened t={t} reload={() => { setOpened(slots.data); setTyped(null); setFailure(null); }} />}
      <ol className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li key={row.id} className="flex items-center gap-1">
            <Input
              dir="auto"
              className="flex-1 max-md:h-11"
              maxLength={40}
              disabled={!organiser}
              aria-label={t("slot_name", { number: index + 1 })}
              aria-invalid={row.name.trim() === ""}
              value={row.name}
              onChange={(event) => { change(rows.map((other) => (other.id === row.id ? { id: row.id, name: event.target.value } : other))); }}
            />
            {organiser ? (
              <>
                <Button type="button" variant="ghost" size="icon" className="size-11" disabled={index === 0} aria-label={t("slot_up", { name: row.name })} onClick={() => { move(index, index - 1); }}>
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-11" disabled={index === rows.length - 1} aria-label={t("slot_down", { name: row.name })} onClick={() => { move(index, index + 1); }}>
                  <ArrowDown aria-hidden="true" />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-11" disabled={rows.length === 1} aria-label={t("slot_remove", { name: row.name })} onClick={() => { change(rows.filter((other) => other.id !== row.id)); }}>
                  <X aria-hidden="true" />
                </Button>
              </>
            ) : null}
          </li>
        ))}
      </ol>
      {named ? null : <p role="alert" className="text-sm text-destructive">{t("slot_missing")}</p>}
      {organiser ? (
        <Button type="button" variant="outline" className="h-11 w-fit px-4" disabled={rows.length >= MOST} onClick={() => { change([...rows, { id: newId(MealSlotId), name: "" }]); }}>
          <Plus aria-hidden="true" />
          {t("slot_add")}
        </Button>
      ) : null}
      {failure === null ? null : <Failure>{failure}</Failure>}
      {organiser ? <SaveLine t={t} saved={saved} saving={save.isPending} disabled={!named} /> : null}
    </form>
  );
}
