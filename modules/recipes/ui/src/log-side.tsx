"use client";
// "Log a meal", beside the foods: how much was made, who ate it (F3) and the leftovers (D12).
import { useId } from "react";
import type { PersonId } from "@gramstock/shared/ids";
import type { PersonColour } from "@gramstock/shared/person-colour";
import type { DateOrder, PrintedDateErrorCode } from "@gramstock/shared/printed-date";
import type { LocalDate } from "@gramstock/shared/dates";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { AmountBox } from "./amount-box.tsx";
import { amountFromZero } from "./cook-model.ts";
import { amountText } from "./format.ts";
import type { Locale, RecipesMessages } from "./messages.ts";

export function Made(props: { t: RecipesMessages; value: string; invalid: boolean; hint: string; saveWeight: boolean | null; onChange: (value: string) => void; onSaveWeight: (save: boolean) => void }) {
  const { t } = props;
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="text-base font-medium">{t("cooked_made_label")}<span aria-hidden="true">{" *"}</span></label>
      <AmountBox id={id} unit="g" value={props.value} invalid={props.invalid} onChange={props.onChange} />
      <p className={props.invalid ? "text-destructive" : "text-muted-foreground"} role={props.invalid ? "alert" : undefined}>{props.invalid ? t("log_number_error") : props.hint}</p>
      {props.saveWeight === null ? null : (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-4 accent-primary" checked={props.saveWeight} onChange={(event) => { props.onSaveWeight(event.target.checked); }} />
          {t("cooked_save_weight")}
        </label>
      )}
    </div>
  );
}

export interface Eater {
  readonly person_id: PersonId;
  readonly name: string;
  readonly colour: PersonColour;
  readonly text: string;
}

export function WhoAte(props: { t: RecipesMessages; locale: Locale; eaters: readonly Eater[]; left: number | null; over: boolean; weighed: boolean; onAte: (person: PersonId, text: string) => void; onWeighed: (weighed: boolean) => void }) {
  const { t, locale, left } = props;
  const unread = props.eaters.some((eater) => eater.text.trim() !== "" && amountFromZero(eater.text) === null);
  const error = unread ? t("log_who_error") : props.over ? t("log_over_made") : null;
  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="mb-2 text-base font-medium">{t("cooked_who")}</legend>
      <p className="text-muted-foreground">{t("log_who_hint")}</p>
      <ul className="flex flex-col divide-y rounded-xl border">
        {props.eaters.map(({ person_id, name, colour, text }) => (
          <li key={person_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <PersonMark name={name} colour={colour} className="size-7 text-xs" />
            <span className="min-w-0 flex-1 font-medium break-words"><bdi>{name}</bdi></span>
            <AmountBox label={t("log_who_label", { name })} unit="g" value={text} invalid={(text.trim() !== "" && amountFromZero(text) === null) || (props.over && text !== "")} onChange={(value) => { props.onAte(person_id, value); }} />
            {/* On a line of its own, so that it never squeezes the name. */}
            {text !== "" || left === null || left <= 0 ? null : (
              <div className="flex w-full justify-end">
                <Button type="button" variant="ghost" className="h-11 px-2 md:h-8" aria-label={t("log_rest_label", { name, amount: amountText(left, "g", locale) })} onClick={() => { props.onAte(person_id, String(left)); }}>
                  {t("log_rest", { amount: amountText(left, "g", locale) })}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error === null ? null : <p role="alert" className="text-destructive">{error}</p>}
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-4 accent-primary" checked={props.weighed} onChange={(event) => { props.onWeighed(event.target.checked); }} />
        {t("cooked_plates_weighed")}
      </label>
    </fieldset>
  );
}

/** Without the planner there is no one to ask about: one amount says what was eaten now. */
export function EatenNow(props: { t: RecipesMessages; value: string; over: boolean; onChange: (value: string) => void }) {
  const { t } = props;
  const id = useId();
  const unread = props.value !== "" && amountFromZero(props.value) === null;
  const error = unread ? t("cooked_amount_error") : props.over ? t("log_over_made") : null;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="font-medium">{t("cooked_eaten_label")}<span aria-hidden="true">{" *"}</span></label>
      <AmountBox id={id} unit="g" value={props.value} invalid={error !== null} onChange={props.onChange} />
      <p className="text-muted-foreground">{t("cooked_eaten_hint")}</p>
      {error === null ? null : <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}

export function LeftoverCard(props: {
  t: RecipesMessages;
  locale: Locale;
  dish: string;
  amount: number;
  frozen: boolean;
  /** Null for a dish that doesn't expire. */
  dated: { readonly useBy: boolean; readonly text: string; readonly order: DateOrder; readonly date: LocalDate | null; readonly error: PrintedDateErrorCode | null; readonly typed: boolean; readonly days: number | null } | null;
  onFrozen: (frozen: boolean) => void;
  onDate: (text: string) => void;
}) {
  const { t, locale, dated, frozen } = props;
  const id = useId();
  const full = (date: LocalDate) => new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4 text-sm">
      <h2 className="text-base font-medium">{t("cooked_leftovers")}</h2>
      <p className="text-muted-foreground">{t("cooked_leftovers_amount", { amount: amountText(props.amount, "g", locale), name: props.dish })}</p>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-4 accent-primary" checked={frozen} onChange={(event) => { props.onFrozen(event.target.checked); }} />
        {t("cooked_freezer")}
      </label>
      {dated === null ? null : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="font-medium">{t(dated.useBy ? "cooked_use_by" : "cooked_best_before")}<span aria-hidden="true">{" *"}</span></label>
          <Input id={id} inputMode="numeric" className="h-11" aria-required="true" value={dated.text} onChange={(event) => { props.onDate(event.target.value); }} />
          <p className={dated.error === null || dated.error === "wrong_length" ? "text-muted-foreground" : "text-destructive"}>
            {dated.error !== null
              ? t(`cooked_date_error_${dated.error}`)
              : dated.date === null
                ? t("log_date_none")
                : t("cooked_date_reads", { date: dated.typed ? full(dated.date) : t("date_estimated", { date: full(dated.date) }) })}
            {!dated.typed && dated.days !== null ? ` ${t(frozen ? "cooked_date_from_frozen" : "cooked_date_from_sealed", { days: dated.days })}` : null}
          </p>
        </div>
      )}
    </div>
  );
}
