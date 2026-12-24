// "Make about" (F4): the finished weight of a meal that is cooked. It starts at what the meals need, this one's
// portions and those of later meals eaten from it; anything more is kept as extra.
import { useId } from "react";
import { Input } from "@gramstock/ui/components/input";
import { amountText, GRAM, numberText, REQUIRED, sum, typedAmount } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

export interface Make {
  /** What the box shows. */
  readonly text: string;
  /** What is made beyond what the meals need; null while what was typed can't be saved. */
  readonly extra: number | null;
  readonly error: string | null;
}

/** `needed` is what the meals take; `extra` what was saved before; `typed` what is in the box, null untouched. */
export function makeOf(t: PlannerMessages, locale: string, input: { readonly needed: number; readonly extra: number; readonly typed: string | null }): Make {
  const { needed, typed } = input;
  if (typed === null) {
    const whole = sum([needed, input.extra]);
    return { text: whole === 0 ? "" : numberText(whole, locale), extra: input.extra, error: null };
  }
  const whole = typedAmount(typed);
  if (whole === null) {
    return { text: typed, extra: typed.trim() === "" ? 0 : null, error: typed.trim() === "" ? null : t("error_make") };
  }
  return whole < needed
    ? { text: typed, extra: null, error: t("make_too_small", { amount: amountText(needed, "g", locale) }) }
    : { text: typed, extra: sum([whole, -needed]), error: null };
}

export function MakeAbout(props: { t: PlannerMessages; locale: string; make: Make; later: number; change: (text: string) => void }) {
  const { t, locale, make } = props;
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{t("make_label")}{REQUIRED}</label>
      <span className="flex items-center gap-2">
        <Input id={id} inputMode="decimal" className="w-28 text-end max-md:h-11" aria-invalid={make.error !== null} aria-describedby={`${id}-hint`} value={make.text} onChange={(event) => { props.change(event.target.value); }} />
        <span className="text-sm text-muted-foreground" aria-hidden="true">{GRAM}</span>
      </span>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("make_hint")}</p>
      {props.later === 0 ? null : <p className="text-sm text-muted-foreground">{t("make_later", { amount: amountText(props.later, "g", locale) })}</p>}
      {make.error === null ? null : <p role="alert" className="text-sm text-destructive">{make.error}</p>}
    </div>
  );
}
