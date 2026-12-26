// How a day or a week compares with a target: a colour, always with an icon, so colour never carries the meaning
// alone. `label` says it in words to a screen reader and on hover; a mark that only illustrates words beside it has none.
import { cn } from "cn";
import { ArrowDown, ArrowUp, ArrowUpDown, Check } from "lucide-react";

/** `none`: the data to tell is missing. */
export type MarkLevel = "on" | "close" | "off" | "none";

/** The designs' green, yellow and red. */
const LEVELS: Record<MarkLevel, string> = {
  on: "bg-[oklch(.52_.13_150)] text-white",
  close: "bg-[oklch(.88_.16_95)] text-[oklch(.27_.06_80)]",
  off: "bg-[oklch(.5_.19_27)] text-white",
  none: "border bg-muted text-foreground",
};

/** A sign, not a word: the same in every language. */
const UNKNOWN = "?";

export function Mark(props: { level: MarkLevel; direction?: "over" | "under" | null; letter?: string; label?: string; className?: string }) {
  const Icon = props.level === "on" ? Check : props.direction === "over" ? ArrowUp : props.direction === "under" ? ArrowDown : ArrowUpDown;
  const named = props.label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": props.label, title: props.label };
  return (
    <span data-slot="mark" data-level={props.level} {...named} className={cn("inline-flex h-6 min-w-6 shrink-0 items-center justify-center gap-0.5 rounded-md px-1 text-xs font-semibold", LEVELS[props.level], props.className)}>
      {props.letter === undefined ? null : <span aria-hidden="true">{props.letter}</span>}
      {props.level === "none" ? <span aria-hidden="true">{UNKNOWN}</span> : <Icon className="size-3 [stroke-width:3.5]" aria-hidden="true" />}
    </span>
  );
}
