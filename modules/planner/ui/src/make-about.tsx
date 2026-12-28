// "Make about" (F4): how many times the recipe is made, with what that yields. The finished weight of the recipe is
// measured or estimated. What this meal's portions don't use is kept, and later meals eaten from it take it first.
import { useId } from "react";
import { Input } from "@gramstock/ui/components/input";
import { amountText, numberText, REQUIRED, sum, TIMES, typedAmount } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

export interface Make {
  /** What the box shows: the multiplier. */
  readonly text: string;
  /** The grams that makes; null while what was typed isn't a number. */
  readonly yields: number | null;
  /** What is made beyond this meal's own portions; null while it can't be saved. */
  readonly extra: number | null;
  readonly error: string | null;
}

const thousandths = (value: number) => Math.round(value * 1000) / 1000;

/**
 * `finished` is the recipe's finished weight, `saved` the batch saved before (null for a new meal, which starts at the
 * recipe once), `own` this meal's portions, `later` those of the meals eaten from it, `typed` what is in the box, null
 * untouched. `grows` says
 * a portion is automatic: it changes with the day, so an untouched box follows what the portions need.
 */
export function makeOf(t: PlannerMessages, locale: string, input: { readonly finished: number; readonly saved: number | null; readonly own: number; readonly later: number; readonly typed: string | null; readonly grows?: boolean }): Make {
  const { finished, own, typed } = input;
  const needed = sum([own, input.later]);
  const times = typed === null ? null : typedAmount(typed);
  const start = input.grows === true ? Math.max(input.saved ?? finished, needed) : (input.saved ?? finished);
  const yields = typed === null ? start : times === null ? null : thousandths(times * finished);
  const text = typed ?? numberText(Math.round((start / finished) * 100) / 100, locale);
  if (yields === null) {
    return { text, yields, extra: null, error: typed?.trim() === "" ? null : t("error_make") };
  }
  if (yields < needed) {
    // Rounded up, so that typing it is enough.
    const least = Math.ceil((needed / finished) * 100) / 100;
    return { text, yields, extra: null, error: t("make_too_small", { times: numberText(least, locale), amount: amountText(needed, "g", locale) }) };
  }
  return { text, yields, extra: sum([yields, -own]), error: null };
}

export function MakeAbout(props: { t: PlannerMessages; locale: string; make: Make; later: number; change: (text: string) => void }) {
  const { t, locale, make } = props;
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{t("make_label")}{REQUIRED}</label>
      <span className="flex items-center gap-2">
        <Input id={id} inputMode="decimal" className="w-20 text-end max-md:h-11" aria-invalid={make.error !== null} aria-describedby={`${id}-yield ${id}-hint`} value={make.text} onChange={(event) => { props.change(event.target.value); }} />
        <span className="text-sm text-muted-foreground" aria-hidden="true">{TIMES}</span>
        <output id={`${id}-yield`} htmlFor={id} className="text-sm font-medium">{make.yields === null ? null : t("make_yield", { amount: amountText(Math.round(make.yields), "g", locale) })}</output>
      </span>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("make_hint")}</p>
      {props.later === 0 ? null : <p className="text-sm text-muted-foreground">{t("make_later", { amount: amountText(props.later, "g", locale) })}</p>}
      {make.error === null ? null : <p role="alert" className="text-sm text-destructive">{make.error}</p>}
    </div>
  );
}
