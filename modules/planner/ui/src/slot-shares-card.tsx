"use client";
// The "How you spread your day" card of the personal settings (F3a): a percentage for each meal slot, saved whole and
// only at 100. Only for someone with nutrition on; for anyone else there is no card.
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { PlannerError } from "@gramstock/planner-contract/errors";
import type { SlotShares } from "@gramstock/planner-contract/inputs";
import type { MealSlotId } from "@gramstock/shared/ids";
import { Input } from "@gramstock/ui/components/input";
import { usePlannerApi } from "./api.tsx";
import { cardClass, ChangedSinceOpened, Failure, PendingCard, SaveLine } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { plannerMessages, type Locale } from "./messages.ts";

const PERCENT = "%";

/** What a box holds as a percentage: 0 when empty, null when it isn't a whole number from 0 to 100. */
function percentOf(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") {
    return 0;
  }
  const value = Number(trimmed);
  return /^\d{1,3}$/u.test(trimmed) && value <= 100 ? value : null;
}

export function SlotSharesCard(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => plannerMessages(locale), [locale]);
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const id = useId();
  const slots = useQuery(api.planner.getSlots.queryOptions());
  const shares = useQuery({ ...api.planner.getSlotShares.queryOptions(), retry: false });
  // The shares as they were when typing started, which a save is checked against.
  const [editing, setEditing] = useState<{ readonly opened: SlotShares; readonly typed: ReadonlyMap<MealSlotId, string> } | null>(null);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.planner.setSlotShares.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
        setEditing(null);
        setTried(false);
        setFailure(null);
        setSaved(true);
      },
      onError: async (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      },
    }),
  );
  const refusal = shares.error instanceof ORPCError ? PlannerError.safeParse(shares.error.data).data : undefined;
  if (refusal?.code === "nutrition_off") {
    return null;
  }
  if (slots.data === undefined || shares.data === undefined) {
    return slots.isError || shares.isError ? <PendingCard t={t} title={t("shares_title")} failed retry={() => { void slots.refetch(); void shares.refetch(); }} /> : null;
  }
  const latest = shares.data;
  const base = editing?.opened ?? latest;
  const textOf = (slot: MealSlotId): string => editing?.typed.get(slot) ?? String(base.shares.find((row) => row.slot_id === slot)?.percent ?? "");
  const rows = slots.data.slots.map((slot) => ({ slot, text: textOf(slot.id), percent: percentOf(textOf(slot.id)) }));
  const empty = rows.every((row) => row.text.trim() === "");
  const invalid = rows.some((row) => row.percent === null);
  const total = rows.reduce((sum, row) => sum + (row.percent ?? 0), 0);
  // A slot the household added since: it counts as 0 until it is given a share.
  const unshared = latest.shares.some((row) => row.percent !== null) ? slots.data.slots.filter((slot) => latest.shares.find((row) => row.slot_id === slot.id)?.percent === null) : [];
  return (
    <form
      className={cardClass}
      noValidate
      aria-label={t("shares_title")}
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        setSaved(false);
        setFailure(null);
        if (invalid || (!empty && total !== 100)) {
          return;
        }
        save.mutate({ shares: empty ? [] : rows.map((row) => ({ slot_id: row.slot.id, percent: row.percent ?? 0 })), expected_updated_at: base.updated_at });
      }}
    >
      <h2 className="font-semibold">{t("shares_title")}</h2>
      <p className="text-sm text-muted-foreground">{t("shares_hint")}</p>
      {latest.updated_at === base.updated_at ? null : <ChangedSinceOpened t={t} reload={() => { setEditing(null); setTried(false); setFailure(null); }} />}
      {unshared.length === 0 ? null : <p className="text-sm break-words">{t("shares_new", { names: new Intl.ListFormat(locale).format(unshared.map((slot) => slot.name)), count: unshared.length })}</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row.slot.id} className="flex items-center justify-between gap-3">
            <label htmlFor={`${id}-${row.slot.id}`} className="min-w-0 break-words"><bdi>{row.slot.name}</bdi></label>
            <span className="flex items-center gap-1">
              <Input
                id={`${id}-${row.slot.id}`}
                inputMode="numeric"
                className="w-20 text-end max-md:h-11"
                aria-invalid={row.percent === null}
                value={row.text}
                onChange={(event) => {
                  setEditing({ opened: base, typed: new Map(editing?.typed).set(row.slot.id, event.target.value) });
                  setSaved(false);
                }}
              />
              <span className="w-5 text-sm text-muted-foreground" aria-hidden="true">{PERCENT}</span>
            </span>
          </li>
        ))}
      </ul>
      {empty || invalid ? null : <p className="text-end text-sm text-muted-foreground tabular-nums">{t("shares_total", { total })}</p>}
      {tried && invalid ? <Failure>{t("shares_invalid")}</Failure> : null}
      {tried && !invalid && !empty && total !== 100 ? <Failure>{t("shares_not_100", { total })}</Failure> : null}
      {failure === null ? null : <Failure>{failure}</Failure>}
      <SaveLine t={t} saved={saved} saving={save.isPending} disabled={false} />
    </form>
  );
}
