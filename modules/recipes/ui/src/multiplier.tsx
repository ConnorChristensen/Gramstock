"use client";
// The multiplier on a recipe's page (E7) and a template's (E12): minus and plus by whole numbers, and a box for any number
// above 0. A box that can't be read leaves the amounts at the last number that could.
import { Minus, Plus } from "lucide-react";
import { useId, useState } from "react";
import { numberText } from "./format.ts";
import type { RecipesMessages } from "./messages.ts";
import { readTimes, timesDown, timesUp } from "./times.ts";

/** How many times one person's bowl. What isn't a number leaves the page at the last one that was, which comes back on leaving the box. */
export function Multiplier(props: { t: RecipesMessages; locale: string; times: number; change: (times: number) => void; tooLarge: boolean }) {
  const { t, locale, times, change } = props;
  const id = useId();
  // Null when the box shows the multiplier itself.
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed !== null && readTimes(typed) === null;
  const problem = bad ? t("times_error") : props.tooLarge ? t("times_too_large") : null;
  const set = (next: number) => {
    setTyped(null);
    change(next);
  };
  const button = "flex w-11 items-center justify-center outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex flex-col gap-1.5">
      <div role="group" aria-label={t("times_group")} className="flex h-11 w-fit rounded-lg border border-input">
        <button type="button" aria-label={t("times_less")} disabled={times <= 1} className={`${button} rounded-s-lg`} onClick={() => { set(timesDown(times)); }}>
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span className="relative flex border-x border-input">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            aria-label={t("times_label")}
            aria-invalid={problem !== null}
            aria-describedby={problem === null ? undefined : `${id}-problem`}
            className="w-24 bg-transparent px-5 text-center text-base font-medium tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:ring-2 aria-invalid:ring-destructive md:text-sm"
            value={typed ?? numberText(times, locale)}
            onChange={(event) => {
              setTyped(event.target.value);
              const next = readTimes(event.target.value);
              if (next !== null) {
                change(next);
              }
            }}
            onBlur={() => { setTyped(null); }}
          />
          <span aria-hidden="true" className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground">{"x"}</span>
        </span>
        <button type="button" aria-label={t("times_more")} className={`${button} rounded-e-lg`} onClick={() => { set(timesUp(times)); }}>
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
      {problem === null ? null : <p id={`${id}-problem`} role="alert" className="text-destructive">{problem}</p>}
    </div>
  );
}
