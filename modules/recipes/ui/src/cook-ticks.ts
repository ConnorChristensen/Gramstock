// What has been ticked in cook mode (E11). It is this browser tab's own, so that a reload in the middle of
// cooking loses nothing, and never reaches the host.
import { z } from "zod";
import { timersKey } from "./cook-timers.ts";

const Ticks = z.object({
  /** The batch they were made for, in g; another batch starts afresh. */
  make: z.number().nullable(),
  got: z.boolean(),
  /** IDs of the ingredient lines gathered, and of those put in. */
  gathered: z.array(z.string()),
  used: z.array(z.string()),
  /** IDs of the steps done, and of those folded away. */
  done: z.array(z.string()),
  shut: z.array(z.string()),
  /** Null until opened or closed by hand or by "Got everything". */
  ingredientsOpen: z.boolean().nullable(),
});
export type Ticks = z.infer<typeof Ticks>;

export const noTicks = (make: number | null): Ticks => ({ make, got: false, gathered: [], used: [], done: [], shut: [], ingredientsOpen: null });

const keyOf = (recipeId: string) => `gramstock.cooking.${recipeId}`;

/** A browser that refuses storage still cooks: the ticks then last as long as the page. */
export function readTicks(recipeId: string, make: number | null): Ticks {
  try {
    const parsed = Ticks.safeParse(JSON.parse(window.sessionStorage.getItem(keyOf(recipeId)) ?? "null"));
    return parsed.success && parsed.data.make === make ? parsed.data : noTicks(make);
  } catch {
    return noTicks(make);
  }
}

export function saveTicks(recipeId: string, ticks: Ticks): void {
  try {
    window.sessionStorage.setItem(keyOf(recipeId), JSON.stringify(ticks));
  } catch {
    // As in `readTicks`.
  }
}

/** Once cooking is stopped or saved, the next time starts with nothing ticked and no timer running. */
export function clearTicks(recipeId: string): void {
  try {
    window.sessionStorage.removeItem(keyOf(recipeId));
    window.sessionStorage.removeItem(timersKey(recipeId));
  } catch {
    // As in `readTicks`.
  }
}

export const toggled = (ids: readonly string[], id: string, on: boolean): string[] => (on ? [...ids.filter((other) => other !== id), id] : ids.filter((other) => other !== id));
