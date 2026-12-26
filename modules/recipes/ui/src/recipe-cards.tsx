// The parts of a recipe as it is read: the ingredients table, the lines of a pasted one and the steps. The recipe's
// page, the page of an unconverted recipe and the paste screen's preview are drawn with these.
import type { ReactNode } from "react";
import type { RecipesMessages } from "./messages.ts";

export const CARD = "rounded-xl border";
export const COLUMNS = "grid items-start gap-4 @min-[44rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]";

export interface IngredientRow {
  readonly id: string;
  /** The food's name and what is said under it. */
  readonly about: ReactNode;
  /** With what there is of it beside it, when the table says that. */
  readonly amount: ReactNode;
  readonly chosen?: boolean;
}

export function IngredientTable(props: { t: RecipesMessages; rows: readonly IngredientRow[]; inStock?: boolean }) {
  const { t, rows } = props;
  if (rows.length === 0) {
    return <p className="border-t p-4 text-sm text-muted-foreground">{t("no_ingredients")}</p>;
  }
  return (
    <table className="w-full border-separate border-spacing-0 text-sm">
      <thead>
        <tr>
          <th scope="col" className="border-y px-4 py-2 text-start font-medium">{t("column_food")}</th>
          <th scope="col" className="border-y px-4 py-2 text-end font-medium">{t(props.inStock === true ? "column_amount_stock" : "column_amount")}</th>
        </tr>
      </thead>
      <tbody className="[&>tr:last-child>td]:border-b-0">
        {rows.map((row) => (
          <tr key={row.id} className={row.chosen === true ? "bg-muted" : undefined}>
            <td className="border-b px-4 py-2.5">{row.about}</td>
            <td className="border-b px-4 py-2.5 text-end tabular-nums">{row.amount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What is needed / what there is, the same on a recipe's page and a template's: red when there isn't enough. */
export function AmountHeld(props: { need: string; have: string; short: boolean; quiet?: boolean }) {
  return (
    <span className={props.short ? "font-medium text-destructive" : props.quiet === true ? "text-muted-foreground" : undefined}>
      <span className="whitespace-nowrap">{props.need}</span> <span className={`whitespace-nowrap ${props.short ? "" : "text-muted-foreground"}`}>{`/ ${props.have}`}</span>
    </span>
  );
}

/** A pasted recipe's lines, each as it was pasted with what was found for it (E9a). */
export function PastedLines(props: { t: RecipesMessages; lines: readonly { readonly id: string; readonly text: string; readonly about: ReactNode; readonly chosen?: boolean }[] }) {
  if (props.lines.length === 0) {
    return <p className="border-t p-4 text-sm text-muted-foreground">{props.t("no_ingredients")}</p>;
  }
  return (
    <ul className="divide-y border-t text-sm">
      {props.lines.map((line) => (
        <li key={line.id} className={`px-4 py-2.5 ${line.chosen === true ? "bg-muted" : ""}`}>
          <p className="break-words" dir="auto">{line.text}</p>
          <div className="mt-1">{line.about}</div>
        </li>
      ))}
    </ul>
  );
}

export interface StepRow {
  readonly id: string;
  readonly text: string;
  /** What goes in at this step, as list items. */
  readonly lines: readonly ReactNode[];
}

export function StepList(props: { t: RecipesMessages; steps: readonly StepRow[] }) {
  return (
    <div className={`${CARD} p-4`}>
      <h2 className="mb-2 font-medium">{props.t("steps")}</h2>
      <ol className="flex flex-col divide-y">
        {props.steps.map((step, index) => (
          <li key={step.id} className="flex gap-3 py-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">{index + 1}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {step.lines.length === 0 ? null : (
                <ul aria-label={props.t("step_ingredients", { number: index + 1 })} className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                  {step.lines}
                </ul>
              )}
              <p className="text-sm leading-relaxed break-words whitespace-pre-line" dir="auto">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
