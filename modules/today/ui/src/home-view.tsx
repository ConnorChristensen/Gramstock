"use client";
// Home (H): the household's date, today's meals and what needs attention. It belongs to no module: the shell puts each
// installed module's part into it, so it shows only what there is.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localDateOf, timestampFromMillis, type LocalDate } from "@gramstock/shared/dates";
import { useTodayApi } from "./api.tsx";
import { todayMessages, type Locale } from "./messages.ts";

/** How often the open screen looks whether the day has ended. */
const CHECK_MS = 30_000;

/** The household's day, moving on at its midnight; undefined until its time zone is known. */
function useHouseholdDay(): LocalDate | undefined {
  const api = useTodayApi();
  const queryClient = useQueryClient();
  const zone = useQuery(api.identity.getHousehold.queryOptions()).data?.time_zone;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => { setNow(Date.now()); }, CHECK_MS);
    return () => { window.clearInterval(timer); };
  }, []);
  const day = zone === undefined ? undefined : localDateOf(timestampFromMillis(now), zone);
  const seen = useRef(day);
  useEffect(() => {
    // Nothing is sent at midnight, so what was read for yesterday is read again.
    if (seen.current !== undefined && day !== seen.current) {
      void queryClient.invalidateQueries();
    }
    seen.current = day;
  }, [day, queryClient]);
  return day;
}

export function HomeView(props: { locale: Locale; actions?: ReactNode; meals?: ReactNode; attention: ReactNode; footer?: ReactNode }) {
  const t = useMemo(() => todayMessages(props.locale), [props.locale]);
  const day = useHouseholdDay();
  const date = day === undefined ? null : new Intl.DateTimeFormat(props.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  return (
    <section className="flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-col items-start gap-3 md:flex-row md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          {date === null ? null : <p className="text-sm text-muted-foreground">{t("today", { date })}</p>}
        </div>
        <div className="flex flex-wrap gap-2">{props.actions}</div>
      </header>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {props.meals === undefined ? null : <div className="flex min-w-0 flex-1 flex-col gap-3">{props.meals}</div>}
        <section aria-labelledby="needs-attention" className={`flex flex-col gap-3 rounded-xl border py-4 ${props.meals === undefined ? "w-full max-w-2xl" : "lg:w-96 lg:shrink-0"}`}>
          <h2 id="needs-attention" className="px-4 font-semibold">{t("attention")}</h2>
          <ul className="peer flex flex-col divide-y">{props.attention}</ul>
          <p className="hidden px-4 text-sm text-muted-foreground peer-empty:block">{t("attention_none")}</p>
          {props.footer === undefined ? null : <div className="px-4">{props.footer}</div>}
        </section>
      </div>
    </section>
  );
}
