// The boxes of a shelf life without its name (C2), for a product's own values and, later, the editor of named ones.
import { useId } from "react";
import { Input } from "@gramstock/ui/components/input";
import type { DateType } from "@gramstock/stock-contract/records";
import type { CatalogMessages } from "./messages.ts";
import { RequiredMark } from "./required-mark.tsx";
import { badLengths, hasNoLength, SHELF_FIELDS, SHELF_UNITS, type ShelfField, type ValuesDraft } from "./shelf-life-model.ts";

/** A choice of a few, side by side. */
export function Segments<Value extends string>(props: { label: string; value: Value; options: readonly { readonly value: Value; readonly label: string }[]; onChange: (value: Value) => void }) {
  return (
    <div role="group" aria-label={props.label} className="inline-flex h-11 w-fit max-w-full items-center rounded-lg bg-muted p-[3px] md:h-9">
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={props.value === option.value}
          className="h-full rounded-md px-2 text-sm font-medium whitespace-nowrap text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
          onClick={() => { props.onChange(option.value); }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ShelfLifeFields(props: { t: CatalogMessages; draft: ValuesDraft; onChange: (draft: ValuesDraft) => void }) {
  const { t, draft } = props;
  const bad = badLengths(draft);
  const kinds: readonly DateType[] = ["best_before", "use_by", "none"];
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-col gap-1">
        <p className="font-medium">
          {t("life_kind_label")}
          <RequiredMark />
        </p>
        <Segments label={t("life_kind_label")} value={draft.kind} options={kinds.map((kind) => ({ value: kind, label: t(`life_${kind}`) }))} onChange={(kind) => { props.onChange({ ...draft, kind }); }} />
        <p className="text-muted-foreground">{t("life_kind_hint")}</p>
      </div>
      {draft.kind === "none" ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">
            {t("life_lengths_label")}
            <RequiredMark />
          </legend>
          <p className="text-muted-foreground">{t("life_lengths_hint")}</p>
          {SHELF_FIELDS.map((field) => (
            <Length key={field} t={t} field={field} draft={draft} bad={bad.includes(field)} onChange={props.onChange} />
          ))}
          {hasNoLength(draft) ? <p className="text-destructive">{t("life_none_filled")}</p> : null}
        </fieldset>
      )}
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input type="checkbox" className="size-5" checked={draft.frozen} onChange={(event) => { props.onChange({ ...draft, frozen: event.target.checked }); }} />
          {t("life_frozen_label")}
        </label>
        <p className="text-muted-foreground">{t("life_frozen_hint")}</p>
      </div>
    </div>
  );
}

function Length(props: { t: CatalogMessages; field: ShelfField; draft: ValuesDraft; bad: boolean; onChange: (draft: ValuesDraft) => void }) {
  const { t, field, draft } = props;
  const id = useId();
  const label = t(`life_field_${field}`);
  return (
    <div className="grid grid-cols-[3.5rem_3rem_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[4.5rem_5rem_auto]">
      <label htmlFor={id} className="font-medium">{label}</label>
      <Input id={id} className="h-11 text-end md:h-9" inputMode="numeric" autoComplete="off" value={draft.texts[field]} aria-invalid={props.bad} onChange={(event) => { props.onChange({ ...draft, texts: { ...draft.texts, [field]: event.target.value } }); }} />
      <Segments label={t("unit_group", { name: label })} value={draft.units[field]} options={SHELF_UNITS.map((unit) => ({ value: unit, label: t(`life_units_${unit}`) }))} onChange={(unit) => { props.onChange({ ...draft, units: { ...draft.units, [field]: unit } }); }} />
      {props.bad ? <p role="alert" className="col-span-3 text-destructive">{t("life_bad_length")}</p> : null}
    </div>
  );
}
