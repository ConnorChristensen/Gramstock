"use client";
// Cook mode's timers (E11): the hook that runs them, the list beside the steps on a wide screen, and on a narrow one
// the strip above the footer that opens the same list.
import { Timer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@gramstock/ui/components/dialog";
import { useMediaQuery } from "@gramstock/ui/hooks/use-media-query";
import { clockText, extended, inOrder, nextUp, paused, readTimers, remaining, resumed, saveTimers, started, type Running } from "./cook-timers.ts";
import type { RecipesMessages } from "./messages.ts";

/** How often the clock is read while a timer is there. */
const BEAT_MS = 500;
/** How long a removed timer can be brought back. */
const UNDO_MS = 8000;

export interface Timers {
  /** Those whose time is up first. */
  readonly list: readonly Running[];
  readonly now: number;
  /** The one just removed, while it can be brought back. */
  readonly gone: Running | null;
  /** Whether there is room for the list beside the steps. */
  readonly beside: boolean;
  readonly open: boolean;
  readonly start: (timer: { id: string; name: string; step: number; seconds: number }) => void;
  /** Takes the person to a timer already started. */
  readonly show: (id: string) => void;
  readonly close: () => void;
  readonly toggle: (id: string) => void;
  readonly more: (id: string) => void;
  readonly remove: (id: string) => void;
  readonly undo: () => void;
}

export const timerElement = (id: string) => `timer-${id}`;

export function useTimers(recipeId: string): Timers {
  const [list, setList] = useState<readonly Running[]>(() => readTimers(recipeId));
  const [now, setNow] = useState(() => Date.now());
  const [gone, setGone] = useState<Running | null>(null);
  const [sheet, setSheet] = useState(false);
  const beside = useMediaQuery("(min-width: 64rem)");
  const ticking = list.length > 0;
  useEffect(() => {
    if (!ticking) {
      return undefined;
    }
    const beat = window.setInterval(() => { setNow(Date.now()); }, BEAT_MS);
    return () => { window.clearInterval(beat); };
  }, [ticking]);
  useEffect(() => {
    if (gone === null) {
      return undefined;
    }
    const timeout = window.setTimeout(() => { setGone(null); }, UNDO_MS);
    return () => { window.clearTimeout(timeout); };
  }, [gone]);

  const change = (next: (current: readonly Running[], at: number) => readonly Running[]) => {
    const at = Date.now();
    setNow(at);
    setList((current) => {
      const changed = next(current, at);
      saveTimers(recipeId, changed);
      return changed;
    });
  };
  const each = (id: string, to: (timer: Running, at: number) => Running) => { change((current, at) => current.map((timer) => (timer.id === id ? to(timer, at) : timer))); };
  return {
    list: inOrder(list, now),
    now,
    gone,
    beside,
    open: sheet && !beside && (list.length > 0 || gone !== null),
    start: (timer) => {
      setGone(null);
      change((current, at) => [...current.filter((other) => other.id !== timer.id), started(timer, at)]);
    },
    show: (id) => {
      if (beside) {
        document.getElementById(timerElement(id))?.focus();
      } else {
        setSheet(true);
      }
    },
    close: () => { setSheet(false); },
    toggle: (id) => { each(id, (timer, at) => (timer.left === null ? paused(timer, at) : resumed(timer, at))); },
    more: (id) => { each(id, extended); },
    remove: (id) => {
      // One whose time is up is only being stopped; a running one removed by mistake would lose its time.
      const removed = list.find((timer) => timer.id === id);
      setGone(removed !== undefined && remaining(removed, Date.now()) > 0 ? removed : null);
      change((current) => current.filter((timer) => timer.id !== id));
    },
    undo: () => {
      if (gone !== null) {
        change((current) => [...current.filter((timer) => timer.id !== gone.id), gone]);
        setGone(null);
      }
    },
  };
}

function TimerList({ t, timers }: { t: RecipesMessages; timers: Timers }) {
  return (
    <>
      <ul className="flex flex-col gap-3">
        {timers.list.map((timer) => {
          const left = remaining(timer, timers.now);
          const up = left <= 0;
          const held = timer.left !== null;
          const { name } = timer;
          return (
            <li key={timer.id} id={timerElement(timer.id)} tabIndex={-1} className={`flex flex-col gap-1.5 rounded-xl border bg-card p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${up ? "border-destructive ring-1 ring-destructive" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-medium break-words">{name}</h3>
                  <p className="text-sm text-muted-foreground">{t("cooking_step", { number: timer.step })}</p>
                </div>
                {up ? null : (
                  <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("timer_remove", { name })} onClick={() => { timers.remove(timer.id); }}>
                    <X aria-hidden="true" />
                  </Button>
                )}
              </div>
              <p role="timer" className={`text-3xl font-semibold tabular-nums ${up ? "text-destructive" : ""}`}>{up ? t("timer_up") : clockText(left)}</p>
              {up ? null : (
                <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary" style={{ width: `${String(Math.max(0, Math.min(100, 100 - (left / timer.total) * 100)))}%` }} />
                </div>
              )}
              <p className="text-sm">{up ? t("timer_ago", { time: clockText(-left) }) : held ? t("timer_paused") : t("timer_of", { time: clockText(timer.total) })}</p>
              <div className="flex flex-wrap gap-2">
                {up ? (
                  <Button type="button" className="h-11 bg-destructive px-4 text-white hover:bg-destructive/90" aria-label={t("timer_stop_named", { name })} onClick={() => { timers.remove(timer.id); }}>{t("timer_stop")}</Button>
                ) : (
                  <Button type="button" variant="outline" className="h-11 px-4" aria-label={t(held ? "timer_resume_named" : "timer_pause_named", { name })} onClick={() => { timers.toggle(timer.id); }}>{t(held ? "timer_resume" : "timer_pause")}</Button>
                )}
                <Button type="button" variant="outline" className="h-11 px-4" aria-label={t("timer_more_named", { name })} onClick={() => { timers.more(timer.id); }}>{t("timer_more")}</Button>
              </div>
            </li>
          );
        })}
      </ul>
      {timers.gone === null ? null : (
        <div role="status" className="flex items-center justify-between gap-2 text-sm">
          <span className="break-words">{t("timer_removed", { name: timers.gone.name })}</span>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={timers.undo}>{t("timer_undo")}</Button>
        </div>
      )}
    </>
  );
}

/** Beside the steps on a wide screen. It also says aloud, to a screen reader, when a timer's time is up. */
export function TimerAside({ t, timers }: { t: RecipesMessages; timers: Timers }) {
  const up = timers.list.filter((timer) => remaining(timer, timers.now) <= 0);
  return (
    <>
      <p role="alert" className="sr-only">{up.map((timer) => t("timer_up_named", { name: timer.name })).join(" ")}</p>
      {!timers.beside || (timers.list.length === 0 && timers.gone === null) ? null : (
        <aside aria-label={t("timers")} className="sticky top-0 flex max-h-screen w-72 shrink-0 flex-col gap-3 self-start overflow-y-auto border-s px-4 py-6">
          <h2 className="text-base font-medium">{t("timers")}</h2>
          <TimerList t={t} timers={timers} />
        </aside>
      )}
    </>
  );
}

/** On a narrow screen: the strip that names the next one, and the sheet with all of them. */
export function TimerStrip({ t, timers }: { t: RecipesMessages; timers: Timers }) {
  const next = nextUp(timers.list, timers.now);
  if (timers.beside) {
    return null;
  }
  const left = next === undefined ? 0 : remaining(next, timers.now);
  const up = next !== undefined && left <= 0;
  return (
    <>
      {next === undefined ? null : (
        <button type="button" aria-haspopup="dialog" className={`flex min-h-12 w-full items-center gap-2 border-t px-4 py-2 text-start text-sm tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset ${up ? "bg-destructive text-white" : "bg-background"}`} onClick={() => { timers.show(next.id); }}>
          <Timer className="size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate font-medium">{up ? t("timer_up_short", { name: next.name }) : t(next.left === null ? "timer_left_short" : "timer_paused_short", { name: next.name, time: clockText(left) })}</span>
          {timers.list.length > 1 ? <span className="shrink-0">{t("timer_and_more", { count: timers.list.length - 1 })}</span> : null}
          <span className="ms-auto font-medium underline underline-offset-4">{t("timers")}</span>
        </button>
      )}
      <Dialog open={timers.open} onOpenChange={(open) => { if (!open) { timers.close(); } }}>
        <DialogContent closeLabel={t("timers_close")} className="top-auto bottom-0 start-0 flex max-h-[85%] max-w-full translate-x-0 translate-y-0 flex-col gap-3 overflow-y-auto rounded-b-none sm:max-w-full rtl:translate-x-0">
          <DialogTitle>{t("timers")}</DialogTitle>
          <DialogDescription className="sr-only">{t("timers_about")}</DialogDescription>
          <TimerList t={t} timers={timers} />
        </DialogContent>
      </Dialog>
    </>
  );
}
