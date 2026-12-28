// A skipped meal on the plan (F2a): the quiet line in its slot, and the panel it opens to undo the skip.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { SlotRecord } from "@gramstock/planner-contract/records";
import type { LocalDate } from "@gramstock/shared/dates";
import { Button } from "@gramstock/ui/components/button";
import { DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { usePlannerApi } from "./api.tsx";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { longDay } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";
import { Panel } from "./panel.tsx";

/** "Skipped", with the names when it isn't everyone. A past day's can't be opened. */
export function SkippedLine(props: { t: PlannerMessages; locale: string; skippers: readonly PersonRecord[]; everyone: boolean; open: (() => void) | null }) {
  const { t } = props;
  const text = props.everyone ? t("skipped") : t("skipped_by", { names: new Intl.ListFormat(props.locale).format(props.skippers.map((person) => person.display_name)) });
  return props.open === null ? (
    <p className="text-xs break-words text-muted-foreground">{text}</p>
  ) : (
    <button type="button" className="min-h-8 w-full rounded-lg px-1 text-start text-xs break-words text-muted-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 max-md:min-h-11" onClick={props.open}>{text}</button>
  );
}

export function SkippedPanel(props: { t: PlannerMessages; locale: string; date: LocalDate; slot: SlotRecord; skippers: readonly PersonRecord[]; close: () => void }) {
  const { t, date, slot } = props;
  const api = usePlannerApi();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const undo = useMutation(
    api.planner.undoSkip.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      },
      onError: async (error) => {
        setFailure(errorMessage(t, error));
        await queryClient.invalidateQueries({ queryKey: api.planner.key() });
      },
    }),
  );
  return (
    <Panel closeLabel={t("close")} close={props.close}>
      <DialogHeader>
        <DialogTitle className="leading-snug break-words">{t("skipped_title", { day: longDay(date, props.locale), slot: slot.name })}</DialogTitle>
        <p className="text-sm text-muted-foreground">{t("skip_hint")}</p>
      </DialogHeader>
      <ul className="flex flex-col">
        {props.skippers.map((person) => (
          <li key={person.id} className="flex items-center gap-3 border-t py-2">
            <PersonMark name={person.display_name} colour={person.colour} className="size-7 text-xs" />
            <bdi className="min-w-0 flex-1 truncate">{person.display_name}</bdi>
            <Button type="button" variant="outline" className="h-11 px-4" aria-label={t("undo_skip_of", { name: person.display_name })} disabled={undo.isPending} onClick={() => { setFailure(null); undo.mutate({ date, slot_id: slot.id, people: [person.id] }); }}>{t("undo_skip")}</Button>
          </li>
        ))}
      </ul>
      {failure === null ? null : <Failure>{failure}</Failure>}
    </Panel>
  );
}
