"use client";
// The settings page. Stock's own household setting is for now one: the order the digits of a date printed on a package are typed in
// (C6). The reminder time (D14) is kept by stock too but has nothing to act on yet, so the page does not offer it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import type { DateOrder } from "@gramstock/shared/printed-date";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { stockMessages, type Locale } from "./messages.ts";

const ORDERS = ["dmy", "mdy"] as const;

const TABS = ["household", "personal"] as const;

/**
 * `household` and `personal` are other modules' cards: the household's come before stock's, the asking person's are on
 * their own tab. Without any personal ones the page is the household's alone.
 */
export function SettingsView(props: { locale: Locale; household?: ReactNode; personal?: ReactNode; open?: string | undefined }) {
  const t = useMemo(() => stockMessages(props.locale), [props.locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const settings = useQuery(api.stock.householdSettings.queryOptions());
  // The settings as they were when the page opened: saving is checked against this version (ERD rule 6.12), so a later read (a live
  // update, J8) must not replace it. `settings.data` is the latest read, only compared to this.
  const [opened, setOpened] = useState<typeof settings.data>(undefined);
  if (opened === undefined && settings.data !== undefined) {
    setOpened(settings.data);
  }
  const [choice, setChoice] = useState<DateOrder | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]>(() => TABS.find((each) => each === props.open) ?? "household");
  const save = useMutation(
    api.stock.updateHouseholdSettings.mutationOptions({
      onSuccess: async (saved) => {
        setOpened(saved);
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
  const tabbed = (own: ReactNode) => {
    const household = (
      <>
        {props.household}
        {own}
        {/* C11: information, not something to agree to. */}
        <section className="flex flex-col gap-2 rounded-xl border p-4">
          <h2 className="font-medium">{t("about_dates_title")}</h2>
          <p className="text-sm text-muted-foreground">{t("about_dates_notice")}</p>
        </section>
      </>
    );
    return props.personal === undefined ? (
      household
    ) : (
      <>
        <div role="tablist" className="flex w-fit gap-1 rounded-lg bg-muted p-1">
          {TABS.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={tab === name} className={`h-9 rounded-md px-4 text-sm font-medium max-md:h-11 ${tab === name ? "bg-background shadow-sm" : "text-muted-foreground"}`} onClick={() => { setTab(name); }}>
              {t(`settings_tab_${name}`)}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t(`settings_${tab}_intro`)}</p>
        <div role="tabpanel" className="flex flex-col gap-4" hidden={tab !== "household"}>{household}</div>
        <div role="tabpanel" className="flex flex-col gap-4" hidden={tab !== "personal"}>{props.personal}</div>
      </>
    );
  };
  // A failed refetch (the connection dropped) must not take the form away: only a read that never succeeded is a failure.
  if (settings.isError && opened === undefined) {
    return (
      <section className={page}>
        {heading}
        {tabbed(
          <>
            <Alert variant="destructive">
              <AlertDescription>{t("load_failed")}</AlertDescription>
            </Alert>
            <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void settings.refetch(); }}>{t("retry")}</Button>
          </>,
        )}
      </section>
    );
  }
  if (settings.data === undefined || opened === undefined) {
    return (
      <section className={page}>
        {heading}
        {tabbed(
          <div role="status">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-24 w-full" />
          </div>,
        )}
      </section>
    );
  }
  const current = opened;
  const changedElsewhere = settings.data.updated_at !== opened.updated_at;
  const chosen = choice ?? current.printed_date_order;
  return (
    <section className={page}>
      {heading}
      {tabbed(
        <>
          {changedElsewhere ? (
            <Alert>
              <AlertDescription>
                <div className="flex flex-col gap-2">
                  <p>{t("settings_changed_since_opened")}</p>
                  <div>
                    <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { setOpened(settings.data); setChoice(null); setFailure(null); }}>{t("reload")}</Button>
                  </div>
                </div>
              </AlertDescription>
            </Alert>
          ) : null}
          <form
            className="flex flex-col gap-4 rounded-xl border p-4"
            onSubmit={(event) => {
              event.preventDefault();
              setSaved(false);
              save.mutate({ expected_updated_at: current.updated_at, reminder_time: current.reminder_time, printed_date_order: chosen });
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
        </>,
      )}
    </section>
  );
}
