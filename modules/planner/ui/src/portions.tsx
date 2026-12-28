// "Who eats" (F2, F3): a tick and an amount for each person of the household, or for a template (F14) only the tick.
import { useId } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { PortionOrigin } from "@gramstock/planner-contract/records";
import type { PersonId } from "@gramstock/shared/ids";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { Input } from "@gramstock/ui/components/input";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { numberText, REQUIRED, sum, typedAmount } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

export interface PortionRow {
  readonly ticked: boolean;
  /** What was typed; null while the box still holds what it started with. */
  readonly typed: string | null;
  readonly start: number | null;
  readonly origin: PortionOrigin;
}

export type PortionRows = ReadonlyMap<PersonId, PortionRow>;

export function textOf(row: PortionRow, locale: string): string {
  return row.typed ?? numberText(row.start, locale);
}

/** The grams of the ticked people, as far as they are typed. */
export function typedTotal(rows: PortionRows, locale: string): number {
  return sum([...rows.values()].filter((row) => row.ticked).map((row) => typedAmount(textOf(row, locale)) ?? 0));
}

/** The portions to save, or what stops them: nobody ticked, or a ticked person without an amount. */
export function portionsToSend(rows: PortionRows, locale: string): { readonly portions: { person_id: PersonId; grams: number; origin: PortionOrigin }[] } | { readonly nobody: true } | { readonly without: PersonId } {
  const portions: { person_id: PersonId; grams: number; origin: PortionOrigin }[] = [];
  for (const [person, row] of rows) {
    if (!row.ticked) {
      continue;
    }
    const grams = typedAmount(textOf(row, locale));
    if (grams === null || grams === 0) {
      return { without: person };
    }
    portions.push({ person_id: person, grams, origin: row.typed === null ? row.origin : "manual" });
  }
  return portions.length === 0 ? { nobody: true } : { portions };
}

export function Portions(props: { t: PlannerMessages; locale: string; people: readonly PersonRecord[]; rows: PortionRows; measure: Measure; change: (rows: PortionRows) => void }) {
  const { t, locale, rows } = props;
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-medium">{t("who_label")}{REQUIRED}</legend>
      {props.people.map((person) => {
        const row = rows.get(person.id);
        if (row === undefined) {
          return null;
        }
        const set = (next: PortionRow) => { props.change(new Map(rows).set(person.id, next)); };
        return (
          <div key={person.id} className="flex min-h-11 items-center gap-3">
            <input id={`${id}-${person.id}`} type="checkbox" className="size-5 accent-primary" checked={row.ticked} onChange={(event) => { set({ ...row, ticked: event.target.checked }); }} />
            <PersonMark name={person.display_name} colour={person.colour} className="size-7 text-xs" />
            <label htmlFor={`${id}-${person.id}`} className="min-w-0 flex-1 truncate py-2"><bdi>{person.display_name}</bdi></label>
            <Input inputMode="decimal" className="w-20 text-end max-md:h-11" aria-label={t("grams_for", { name: person.display_name })} disabled={!row.ticked} value={textOf(row, locale)} onChange={(event) => { set({ ...row, typed: event.target.value }); }} />
            <span className="w-5 text-sm text-muted-foreground" aria-hidden="true">{props.measure}</span>
          </div>
        );
      })}
      <p className="text-sm text-muted-foreground">{t("who_hint")}</p>
    </fieldset>
  );
}

/** For a meal from a template: the bowl says how much everyone gets. */
export function Eaters(props: { t: PlannerMessages; people: readonly PersonRecord[]; rows: PortionRows; change: (rows: PortionRows) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{props.t("who_label")}{REQUIRED}</legend>
      <div className="flex flex-wrap gap-x-5">
        {props.people.map((person) => {
          const row = props.rows.get(person.id);
          return row === undefined ? null : (
            <label key={person.id} className="flex min-h-11 min-w-0 items-center gap-2">
              <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={row.ticked} onChange={(event) => { props.change(new Map(props.rows).set(person.id, { ...row, ticked: event.target.checked })); }} />
              <bdi className="min-w-0 truncate">{person.display_name}</bdi>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
