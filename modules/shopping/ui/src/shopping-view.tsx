"use client";
// The household's shopping list (G1, G4, G5): the add box, what is left to buy and what is ticked.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { EntryWire } from "@gramstock/shopping-contract/wire";
import { formatAmount } from "@gramstock/shared/format-amount";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { AddBox } from "./add-box.tsx";
import { useShoppingApi } from "./api.tsx";
import { EntryDialog } from "./entry-dialog.tsx";
import { errorMessage } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import { shoppingMessages, type Locale, type ShoppingMessages } from "./messages.ts";

interface Line {
  readonly entry: EntryWire;
  readonly name: string;
  readonly view: FoodViewWire | undefined;
}

export function ShoppingView(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => shoppingMessages(locale), [locale]);
  const api = useShoppingApi();
  const client = useQueryClient();
  const nameOf = useFoodName(locale);
  const entries = useQuery(api.shopping.listEntries.queryOptions());
  // Deleted foods too: they stay on the list by name (B18).
  const ids = [...new Set((entries.data ?? []).flatMap((entry) => entry.food_id ?? []))];
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0, placeholderData: (previous) => previous });
  const [opened, setOpened] = useState<EntryWire | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: api.shopping.key() });
  const tick = useMutation(api.shopping.tickEntry.mutationOptions({ onSettled: refresh }));
  const untick = useMutation(api.shopping.untickEntry.mutationOptions({ onSettled: refresh }));
  const clear = useMutation(api.shopping.clearTicked.mutationOptions({ onSettled: refresh }));

  const views = new Map((foods.data ?? []).map((view) => [view.food.id, view]));
  const named = ids.every((id) => views.has(id));
  const lines: Line[] = (entries.data ?? []).map((entry) => {
    const view = entry.food_id === null ? undefined : views.get(entry.food_id);
    return { entry, view, name: entry.free_text ?? (view === undefined ? "" : nameOf(view)) };
  });
  const toBuy = lines.filter((line) => line.entry.checked_at === null);
  const ticked = lines.filter((line) => line.entry.checked_at !== null);
  const failed = entries.isError && entries.data === undefined || foods.isError && !named;
  const loading = entries.data === undefined || !named;
  const openedLine = opened === null ? undefined : lines.find((line) => line.entry.id === opened.id);
  const openedView = opened?.food_id === null || opened === null ? undefined : views.get(opened.food_id);
  const failure = tick.error ?? untick.error ?? clear.error;
  const table = (of: readonly Line[], done: boolean) => (
    <Lines
      t={t}
      locale={locale}
      lines={of}
      done={done}
      open={setOpened}
      toggle={(entry) => {
        tick.reset();
        untick.reset();
        clear.reset();
        (done ? untick : tick).mutate({ id: entry.id });
      }}
    />
  );

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:mx-0 md:p-6">
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <AddBox t={t} locale={locale} />
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(t, failure)}</AlertDescription>
        </Alert>
      )}
      {failed ? (
        <div className="flex flex-col items-start gap-3">
          <Alert variant="destructive">
            <AlertDescription>{t("load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void entries.refetch(); void foods.refetch(); }}>{t("retry")}</Button>
        </div>
      ) : loading ? (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-48 w-full" />
        </div>
      ) : lines.length === 0 ? (
        <div className="flex flex-col gap-1 rounded-xl border p-6 text-center">
          <p className="font-medium">{t("empty_title")}</p>
          <p className="text-sm text-muted-foreground">{t("empty_hint")}</p>
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="flex gap-1 text-sm font-medium">
              {t("to_buy")}
              <span className="text-muted-foreground">{new Intl.NumberFormat(locale).format(toBuy.length)}</span>
            </h2>
            {toBuy.length === 0 ? <p className="text-sm text-muted-foreground">{t("nothing_to_buy")}</p> : table(toBuy, false)}
          </section>
          {ticked.length === 0 ? null : (
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex gap-1 text-sm font-medium">
                  {t("ticked")}
                  <span className="text-muted-foreground">{new Intl.NumberFormat(locale).format(ticked.length)}</span>
                </h2>
                <Button type="button" variant="ghost" className="h-11 px-3 md:h-8" disabled={clear.isPending} onClick={() => { clear.mutate({ ids: ticked.map((line) => line.entry.id) }); }}>{t("clear_ticked")}</Button>
              </div>
              {table(ticked, true)}
            </section>
          )}
        </>
      )}
      {opened === null ? null : (
        <EntryDialog
          key={`${opened.id} ${opened.updated_at}`}
          t={t}
          opened={opened}
          latest={openedLine?.entry}
          name={opened.free_text ?? (openedView === undefined ? "" : nameOf(openedView))}
          measure={openedView?.food.measure ?? null}
          reload={setOpened}
          close={() => { setOpened(null); }}
        />
      )}
    </main>
  );
}

function Lines(props: { t: ShoppingMessages; locale: string; lines: readonly Line[]; done: boolean; toggle: (entry: EntryWire) => void; open: (entry: EntryWire) => void }) {
  const { t, done } = props;
  return (
    <div className={`overflow-hidden rounded-xl border max-md:-mx-4 max-md:rounded-none max-md:border-x-0 ${done ? "bg-muted/30" : ""}`}>
      <div className="flex gap-2 border-b px-4 py-2 text-sm text-muted-foreground" aria-hidden="true">
        <span className="w-10 shrink-0" />
        <span className="flex-1">{t("col_product")}</span>
        <span>{t("col_amount")}</span>
      </div>
      <ul className="divide-y">
        {props.lines.map(({ entry, name, view }) => (
          <li key={entry.id} className="flex min-h-14 items-stretch gap-2 px-4 md:min-h-11">
            <label className="flex w-10 shrink-0 cursor-pointer items-center">
              <input type="checkbox" className="size-5 accent-primary" checked={done} aria-label={t(done ? "untick_label" : "tick_label", { name })} onChange={() => { props.toggle(entry); }} />
            </label>
            <button type="button" aria-label={t("change_label", { name })} className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => { props.open(entry); }}>
              <bdi className={`min-w-0 break-words font-medium ${done ? "text-muted-foreground line-through" : ""}`}>{name}</bdi>
              <span className={`shrink-0 ${done ? "text-muted-foreground line-through" : ""}`}>{entry.amount === null || view === undefined ? "" : formatAmount(entry.amount, view.food.measure, props.locale)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
