"use client";
// One entry opened from the list: a food's amount or a free entry's words, and removing it. What was opened is kept,
// so a change made meanwhile is said and not overwritten (J8, ERD rule 6.12).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { EntryWire } from "@gramstock/shopping-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { parseAmount } from "./amount.ts";
import { useShoppingApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import type { ShoppingMessages } from "./messages.ts";

export function EntryDialog(props: {
  t: ShoppingMessages;
  /** The entry as it is now; undefined once it has left the list. */
  latest: EntryWire | undefined;
  opened: EntryWire;
  name: string;
  /** Null for free text. */
  measure: Measure | null;
  reload: (entry: EntryWire) => void;
  close: () => void;
}) {
  const { t, opened, latest, measure } = props;
  const api = useShoppingApi();
  const client = useQueryClient();
  const id = useId();
  const free = opened.food_id === null;
  const [text, setText] = useState(free ? (opened.free_text ?? "") : String(opened.amount ?? ""));
  const [bad, setBad] = useState(false);
  const done = async () => {
    await client.invalidateQueries({ queryKey: api.shopping.key() });
    props.close();
  };
  const save = useMutation(api.shopping.updateEntry.mutationOptions({ onSuccess: done }));
  const remove = useMutation(api.shopping.removeEntry.mutationOptions({ onSuccess: done }));
  const busy = save.isPending || remove.isPending;
  const changed = latest !== undefined && latest.updated_at !== opened.updated_at && !save.isPending;
  const submit = () => {
    const parsed = free ? null : parseAmount(text);
    const invalid = parsed === null ? text.trim() === "" : !parsed.ok;
    setBad(invalid);
    if (invalid || busy) {
      return;
    }
    save.mutate({ id: opened.id, expected_updated_at: opened.updated_at, ...(parsed === null ? { free_text: text } : { amount: parsed.ok ? parsed.value : null }) });
  };
  const failure = save.error ?? remove.error;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) { props.close(); } }}>
      <DialogContent closeLabel={t("close")} aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="pe-8"><bdi>{props.name}</bdi></DialogTitle>
        </DialogHeader>
        {changed ? (
          <Alert>
            <AlertDescription>
              <div className="flex flex-col items-start gap-2">
                <p>{t("changed_since_opened")}</p>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { props.reload(latest); }}>{t("reload")}</Button>
              </div>
            </AlertDescription>
          </Alert>
        ) : null}
        <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={id}>{t(free ? "name_label" : "amount_label")}</label>
          <div className="relative">
            <Input id={id} dir="auto" autoComplete="off" inputMode={free ? "text" : "decimal"} maxLength={free ? 200 : 13} aria-invalid={bad} className={`h-11 ${measure === null ? "" : "pe-9"}`} value={text} onChange={(event) => { setText(event.target.value); setBad(false); }} />
            {measure === null ? null : <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{measure}</span>}
          </div>
          {bad ? <p role="alert" className="text-sm text-destructive">{t(free ? "name_required" : "amount_invalid")}</p> : null}
          {failure === null ? null : (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(t, failure)}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" className="h-11 px-3 text-destructive" disabled={busy} onClick={() => { remove.mutate({ id: opened.id }); }}>{t("remove")}</Button>
            <Button type="submit" className="h-11 px-4" disabled={busy}>{t(save.isPending ? "saving" : "save")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
