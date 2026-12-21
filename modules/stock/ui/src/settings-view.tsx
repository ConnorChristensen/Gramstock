"use client";
// The household's stock settings page. For now one setting: the order the digits of a date printed on a package are typed in
// (C6). Caution and the reminder time (C4, D14) are kept by stock too but have nothing to act on yet, so the page does not offer them.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { DateOrder } from "@gramstock/shared/printed-date";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { stockMessages, type Locale } from "./messages.ts";

const ORDERS = ["dmy", "mdy"] as const;

export function SettingsView(props: { locale: Locale }) {
  const t = useMemo(() => stockMessages(props.locale), [props.locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const settings = useQuery(api.stock.householdSettings.queryOptions());
  const [choice, setChoice] = useState<DateOrder | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.stock.updateHouseholdSettings.mutationOptions({
      onSuccess: async () => {
        setFailure(null);
        setSaved(true);
        setChoice(null);
        await queryClient.invalidateQueries({ queryKey: api.stock.householdSettings.key() });
      },
      onError: (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
      },
    }),
  );
  const page = "mx-auto flex w-full max-w-xl flex-col gap-4 p-2 sm:p-4";
  const heading = (
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-xl font-semibold">{t("settings_title")}</h1>
      <a href="/stock" className="text-sm underline">{t("settings_back")}</a>
    </div>
  );
  if (settings.isError) {
    return (
      <section className={page}>
        {heading}
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void settings.refetch(); }}>{t("retry")}</Button>
      </section>
    );
  }
  if (settings.data === undefined) {
    return (
      <section className={page} role="status">
        <span className="sr-only">{t("loading")}</span>
        {heading}
        <Skeleton className="h-24 w-full" />
      </section>
    );
  }
  const current = settings.data;
  const chosen = choice ?? current.printed_date_order;
  return (
    <section className={page}>
      {heading}
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          save.mutate({ expected_updated_at: current.updated_at, caution: current.caution, reminder_time: current.reminder_time, printed_date_order: chosen });
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">{t("settings_date_order_title")}</legend>
          <p className="text-sm text-muted-foreground">{t("settings_date_order_description")}</p>
          {ORDERS.map((order) => (
            <label key={order} className="flex min-h-11 items-center gap-3 rounded-md border px-3">
              <input type="radio" name="printed_date_order" value={order} checked={chosen === order} onChange={() => { setChoice(order); setSaved(false); }} />
              <span>{t(`settings_date_order_${order}`)}</span>
            </label>
          ))}
        </fieldset>
        {failure === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
        {saved ? <p role="status" className="text-sm text-muted-foreground">{t("settings_saved")}</p> : null}
        <div className="flex justify-end">
          <Button type="submit" className="h-11 px-4" disabled={save.isPending || chosen === current.printed_date_order}>{t("settings_save")}</Button>
        </div>
      </form>
    </section>
  );
}
