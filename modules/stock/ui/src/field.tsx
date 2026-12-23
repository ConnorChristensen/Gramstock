// A labelled input with a line for what is said about the typing: shared by the screens that ask for a count, an amount or a date.
import type { ReactNode } from "react";

/** What a field says about what was typed: an error, or a plain note such as how a date was read. */
export interface Status {
  readonly text: string;
  readonly tone: "error" | "note";
}

/**
 * A labelled input with its hint, which stays as it is, and a line for what is said about the typing. That line has a fixed
 * height, so the form does not move as the text under the box changes while someone types. The label is tied to the input by being around it.
 */
export function Field(props: { label: string; required?: boolean; hint: string | null; status: Status | null; children: ReactNode }) {
  const { status } = props;
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      <span>
        {props.label}
        {props.required === true ? <span aria-hidden="true">{" *"}</span> : null}
      </span>
      {props.children}
      {props.hint === null ? null : <span className="text-sm font-normal text-muted-foreground">{props.hint}</span>}
      <span role={status?.tone === "error" ? "alert" : undefined} className={`min-h-5 text-sm font-normal ${status?.tone === "error" ? "text-destructive" : "text-muted-foreground"}`}>
        {status?.text}
      </span>
    </label>
  );
}
