"use client";
// A labelled box of the sign-in, joining and password forms, with its hint and what is wrong with it.
import { useId, type ComponentProps } from "react";
import { Input } from "@gramstock/ui/components/input";

export function Field(props: { label: string; hint?: string; problem?: string | null; required?: boolean } & Omit<ComponentProps<typeof Input>, "id">) {
  const { label, hint, problem, required, ...input } = props;
  const id = useId();
  const described = [hint === undefined ? null : `${id}-hint`, problem === null || problem === undefined ? null : `${id}-problem`].filter((each) => each !== null).join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {required === true ? <span aria-hidden="true">{" *"}</span> : null}
      </label>
      <Input {...input} id={id} className="h-11" required={required} aria-invalid={problem !== null && problem !== undefined} aria-describedby={described === "" ? undefined : described} />
      {hint === undefined ? null : <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {problem === null || problem === undefined ? null : <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
