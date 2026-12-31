// The timers running in cook mode (E11). They are this browser tab's own, as the ticks are, and are read off the
// clock: one holds when it ends, not how long it has left, so it stays right while the screen sleeps.
import { z } from "zod";

const Running = z.object({
  /** The step's ID and the timer's place in it. */
  id: z.string(),
  name: z.string(),
  /** The step's number when it was started. */
  step: z.number(),
  /** In ms, added minutes included. */
  total: z.number(),
  /** When it ends; unused while paused. */
  end: z.number(),
  /** What is left while paused, in ms; null while it runs. */
  left: z.number().nullable(),
});
export type Running = z.infer<typeof Running>;

const MINUTE = 60_000;

export const timerId = (stepId: string, index: number): string => `${stepId}.${String(index)}`;

export function started(timer: { id: string; name: string; step: number; seconds: number }, now: number): Running {
  const total = timer.seconds * 1000;
  return { id: timer.id, name: timer.name, step: timer.step, total, end: now + total, left: null };
}

/** In ms; 0 or less once its time is up, by how long ago. */
export const remaining = (timer: Running, now: number): number => timer.left ?? timer.end - now;

export const paused = (timer: Running, now: number): Running => ({ ...timer, left: Math.max(0, timer.end - now) });

export const resumed = (timer: Running, now: number): Running => (timer.left === null ? timer : { ...timer, end: now + timer.left, left: null });

/** One minute more. On one whose time is up, it counts a minute from now. */
export function extended(timer: Running, now: number): Running {
  if (remaining(timer, now) <= 0) {
    return { ...timer, total: MINUTE, end: now + MINUTE, left: null };
  }
  return { ...timer, total: timer.total + MINUTE, end: timer.end + MINUTE, left: timer.left === null ? null : timer.left + MINUTE };
}

/** Those whose time is up first, the rest in the order they were started. */
export const inOrder = (timers: readonly Running[], now: number): Running[] => [...timers].sort((a, b) => Number(remaining(b, now) <= 0) - Number(remaining(a, now) <= 0));

/** The one to name where only one fits: the one with the least left. */
export const nextUp = (timers: readonly Running[], now: number): Running | undefined => [...timers].sort((a, b) => remaining(a, now) - remaining(b, now))[0];

/** "1:20:00", "13:06", "0:12". A started second counts as a whole one. */
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours > 0 ? `${String(hours)}:${two(minutes)}` : String(minutes)}:${two(seconds % 60)}`;
}

export const timersKey = (recipeId: string) => `gramstock.timers.${recipeId}`;

/** A browser that refuses storage still runs them, for as long as the page is open. */
export function readTimers(recipeId: string): Running[] {
  try {
    const parsed = z.array(Running).safeParse(JSON.parse(window.sessionStorage.getItem(timersKey(recipeId)) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function saveTimers(recipeId: string, timers: readonly Running[]): void {
  try {
    window.sessionStorage.setItem(timersKey(recipeId), JSON.stringify(timers));
  } catch {
    // As in `readTimers`.
  }
}
