"use client";
// The two corrections made on a package itself (D18): the amount left and the date. Each opens in place on the package's card;
// Enter saves and Escape cancels.
import { useQuery } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { useStockApi } from "./api.tsx";
import { parseAmount, parseDateText, typedDate } from "./add-form.ts";
import { formatAmount, formatFullDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import type { DateType } from "./stock-display.ts";

/** Marks an editor, so that Escape in it cancels the edit and does not also close the sheet around it. */
export const EDITOR_ATTRIBUTE = "data-package-editor";

interface FormProps {
  readonly t: StockMessages;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly hint: string;
  readonly bad: boolean;
  readonly save: string;
  readonly busy: boolean;
  /** Null while what is typed can't be saved. */
  readonly onSave: (() => void) | null;
  readonly onCancel: () => void;
  readonly inputMode: "decimal" | "text";
  readonly unit?: ReactNode;
}

function EditForm(props: FormProps) {
  const { t } = props;
  const id = useId();
  return (
    <form
      {...{ [EDITOR_ATTRIBUTE]: true }}
      className="flex flex-col gap-1.5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!props.busy) {
          props.onSave?.();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          props.onCancel();
        }
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="font-medium">
          {props.label}
          <span aria-hidden="true">{" *"}</span>
        </label>
        <div className="relative">
          <Input id={id} inputMode={props.inputMode} autoComplete="off" autoFocus className={`font-normal max-md:h-11 ${props.unit === undefined ? "" : "pe-11"}`} aria-required="true" aria-invalid={props.bad} value={props.value} onFocus={(event) => { event.target.select(); }} onChange={(event) => { props.onChange(event.target.value); }} />
          {props.unit === undefined ? null : <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 font-normal text-muted-foreground">{props.unit}</span>}
        </div>
      </div>
      <p aria-live="polite" className={`text-pretty ${props.bad ? "text-destructive" : "text-muted-foreground"}`}>{props.hint}</p>
      <p className="text-muted-foreground">{t("edit_scope")}</p>
      <div className="flex justify-end gap-2 pt-1.5">
        <Button type="button" size="sm" variant="outline" className="max-md:h-11 max-md:text-sm" onClick={props.onCancel}>{t("add_cancel")}</Button>
        <Button type="submit" size="sm" className="max-md:h-11 max-md:text-sm" disabled={props.busy || props.onSave === null}>{props.save}</Button>
      </div>
    </form>
  );
}

export interface AmountEditorProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly measure: Measure;
  readonly size: number;
  readonly remaining: number;
  readonly sealed: boolean;
  /** A loose product's package has no full size: any amount can be typed. */
  readonly loose: boolean;
  readonly busy: boolean;
  readonly onSave: (amount: number) => void;
  readonly onCancel: () => void;
}

export function AmountEditor(props: AmountEditorProps) {
  const { t, loose } = props;
  const [text, setText] = useState(() => new Intl.NumberFormat(props.locale, { useGrouping: false, maximumFractionDigits: 3 }).format(props.remaining));
  const parsed = parseAmount(text);
  const full = formatAmount(props.size, props.measure, props.locale);
  const tooMuch = parsed.ok && !loose && parsed.value > props.size;
  let hint: string;
  if (!parsed.ok) {
    hint = t(/^0+([.,]0+)?$/u.test(text.trim()) ? "amount_hint_nothing" : "amount_hint_number");
  } else if (loose) {
    hint = t("amount_hint_weigh");
  } else if (tooMuch) {
    hint = t("amount_hint_max", { size: full });
  } else {
    hint = t("amount_hint_full", { size: full }) + (props.sealed && parsed.value < props.size ? ` ${t("amount_hint_opens")}` : "");
  }
  return (
    <EditForm
      t={t}
      label={t("amount_left_label")}
      inputMode="decimal"
      unit={props.measure === "g" ? t("unit_g") : t("unit_ml")}
      value={text}
      onChange={setText}
      hint={hint}
      bad={!parsed.ok || tooMuch}
      save={t("amount_save")}
      busy={props.busy}
      onSave={parsed.ok && !tooMuch ? () => { props.onSave(parsed.value); } : null}
      onCancel={props.onCancel}
    />
  );
}

export interface DateEditorProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly dateType: DateType;
  readonly date: string | null;
  readonly today: string | null;
  readonly busy: boolean;
  readonly onSave: (date: string) => void;
  readonly onCancel: () => void;
}

export function DateEditor(props: DateEditorProps) {
  const api = useStockApi();
  // Digits are read in the household's order (C6), so the box waits for it rather than guessing.
  const settings = useQuery(api.stock.householdSettings.queryOptions());
  const order = settings.data?.printed_date_order;
  return order === undefined ? <p role="status" className="text-muted-foreground">{props.t("loading")}</p> : <DateForm {...props} order={order} />;
}

function DateForm(props: DateEditorProps & { order: "dmy" | "mdy" }) {
  const { t, order, today } = props;
  const [text, setText] = useState(() => (props.date === null ? "" : typedDate(props.date, order)));
  const result = parseDateText(text, order);
  const date = result.ok ? result.value : null;
  let hint: string;
  if (!result.ok) {
    hint = t(`add_date_error_${result.error}`);
  } else if (date === null) {
    hint = t("add_date_hint_required", { format: t(`date_format_${order}`), example: t(`date_example_${order}`) });
  } else {
    hint = t("add_date_reads", { date: formatFullDate(date, props.locale) }) + (today !== null && date < today ? ` ${t("date_passed")}` : "");
  }
  const label = props.dateType === "use_by" ? t("add_date_label_use_by") : t("add_date_label_best_before");
  return (
    <EditForm
      t={t}
      label={label}
      inputMode="text"
      value={text}
      onChange={setText}
      hint={hint}
      bad={!result.ok}
      save={t("date_save")}
      busy={props.busy}
      onSave={date === null ? null : () => { props.onSave(date); }}
      onCancel={props.onCancel}
    />
  );
}
