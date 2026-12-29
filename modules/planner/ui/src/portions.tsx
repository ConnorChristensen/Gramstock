// "Who eats" (F2, F3): a tick and an amount for each person of the household, saying where the amount comes from:
// worked out from their targets, typed, or their usual portion. A typed amount stays until it is put back.
import { Lock, Undo2 } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import type { PortionOrigin } from "@gramstock/planner-contract/records";
import type { PortionPreviewWire } from "@gramstock/planner-contract/wire";
import type { PersonId } from "@gramstock/shared/ids";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { numberText, REQUIRED, sum, typedAmount } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

export interface PortionRow {
  readonly ticked: boolean;
  /** What was typed; null while the box still holds what it started with. */
  readonly typed: string | null;
  readonly start: number | null;
  /** What they get when nothing is typed or worked out: their usual portion, or a template's amounts. */
  readonly usual: number | null;
  readonly origin: PortionOrigin;
  /** Whether the meal already holds this portion. */
  readonly saved: boolean;
}

export type PortionRows = ReadonlyMap<PersonId, PortionRow>;

export type Previewed = PortionPreviewWire["people"];

export function textOf(row: PortionRow, locale: string): string {
  return row.typed ?? numberText(row.start, locale);
}

/**
 * The rows as they would be saved: an automatic one holds what it comes to, and one that can't be automatic is the
 * usual portion, unless the meal already holds it (a meal that can't be sized any more stays as it was).
 */
export function settled(rows: PortionRows, preview: Previewed | undefined): PortionRows {
  return new Map(
    [...rows].map(([person, row]) => {
      const found = preview?.find((each) => each.person_id === person);
      if (row.typed !== null || row.origin !== "auto" || found === undefined) {
        return [person, row];
      }
      if (found.capable) {
        return [person, { ...row, start: found.grams ?? row.start }];
      }
      return [person, row.saved ? row : { ...row, start: row.usual, origin: "default" as const }];
    }),
  );
}

/** What the preview is asked about: the ticked people, and how each one's amount is set. */
export function previewRows(rows: PortionRows) {
  return [...rows]
    .filter(([, row]) => row.ticked)
    .map(([person_id, row]) => {
      const origin = row.typed === null ? row.origin : "manual";
      return { person_id, origin, grams: origin === "auto" && row.start !== null && row.start > 0 ? row.start : null };
    });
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

/** `rows` is what is being edited, `shown` what that comes to (`settled`). */
export function Portions(props: {
  t: PlannerMessages;
  locale: string;
  people: readonly PersonRecord[];
  rows: PortionRows;
  shown: PortionRows;
  preview: Previewed | undefined;
  measure: Measure;
  /** F10a: of a day gone by, so who ate. */
  past?: boolean;
  change: (rows: PortionRows) => void;
  /** F2a, on a planned meal: someone unticked can skip it. Not who has another meal in the slot. */
  skipping?: { readonly chosen: ReadonlySet<PersonId>; readonly blocked: ReadonlySet<PersonId>; readonly change: (person: PersonId, skips: boolean) => void };
  /** Why a person's portion can't be worked out. */
  why: (person: PersonRecord, unbalanced: NonNullable<Previewed[number]["unbalanced"]>) => ReactNode;
}) {
  const { t, locale, rows } = props;
  const id = useId();
  return (
    <fieldset className="flex flex-col">
      <legend className="text-sm font-medium">{t(props.past === true ? "who_ate_label" : "who_label")}{REQUIRED}</legend>
      <p className="mb-2 text-sm text-muted-foreground">{t(props.measure === "g" ? "who_hint" : "who_hint_ml")}</p>
      {props.people.map((person) => {
        const row = rows.get(person.id);
        const shown = props.shown.get(person.id);
        if (row === undefined || shown === undefined) {
          return null;
        }
        const found = row.ticked ? props.preview?.find((each) => each.person_id === person.id) : undefined;
        const set = (next: PortionRow) => { props.change(new Map(rows).set(person.id, next)); };
        const capable = found?.capable === true;
        const locked = row.ticked && (row.typed !== null || row.origin === "manual") && (capable || row.usual !== null);
        const note = !row.ticked || found?.unbalanced != null || locked ? null : shown.origin === "default" ? t("usual_short") : capable && found.grams !== null ? t("automatic") : null;
        return (
          <div key={person.id} className="flex flex-col gap-1 border-t py-3">
            <div className="flex min-h-11 items-center gap-3">
              <input id={`${id}-${person.id}`} type="checkbox" className="size-5 accent-primary" checked={row.ticked} onChange={(event) => { set({ ...row, ticked: event.target.checked }); }} />
              <PersonMark name={person.display_name} colour={person.colour} className="size-7 text-xs" />
              <label htmlFor={`${id}-${person.id}`} className="min-w-0 flex-1 truncate py-2"><bdi>{person.display_name}</bdi></label>
              <Input inputMode="decimal" className="w-24 text-end max-md:h-11" aria-label={t("grams_for", { name: person.display_name })} aria-describedby={`${id}-${person.id}-note`} disabled={!row.ticked} value={textOf(shown, locale)} onChange={(event) => { set({ ...row, typed: event.target.value }); }} />
              <span className="w-5 text-sm text-muted-foreground" aria-hidden="true">{props.measure}</span>
            </div>
            {props.skipping === undefined || row.ticked || props.skipping.blocked.has(person.id) ? null : (
              <label className="flex min-h-11 items-center gap-3 ps-8 text-sm">
                <input type="checkbox" className="size-5 accent-primary" aria-label={t("skips_instead_for", { name: person.display_name })} checked={props.skipping.chosen.has(person.id)} onChange={(event) => { props.skipping?.change(person.id, event.target.checked); }} />
                {t("skips_instead")}
              </label>
            )}
            <div id={`${id}-${person.id}-note`} className="flex flex-col items-end gap-1 text-sm text-muted-foreground empty:hidden">
              {note === null ? null : <span>{note}</span>}
              {locked ? (
                <>
                  <span className="flex items-center gap-1 text-foreground">
                    <Lock className="size-3.5" aria-hidden="true" />
                    {t("set_by_you")}
                  </span>
                  <Button type="button" variant="link" className="h-auto min-h-8 px-0 underline max-md:min-h-11" onClick={() => { set(capable ? { ...row, typed: null, origin: "auto", start: row.start ?? row.usual } : { ...row, typed: null, origin: "default", start: row.usual }); }}>
                    <Undo2 className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
                    {t(capable ? "back_to_automatic" : "back_to_usual")}
                  </Button>
                </>
              ) : null}
              {found?.unbalanced == null ? null : <div className="w-full">{props.why(person, found.unbalanced)}</div>}
            </div>
          </div>
        );
      })}
      {props.preview?.some((each) => each.capable) === true ? <p className="border-t pt-3 text-sm text-muted-foreground">{t("automatic_hint")}</p> : null}
    </fieldset>
  );
}
