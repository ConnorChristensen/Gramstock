// A person's mark (A11): their initial on their colour, wherever the app marks a person. It is decoration beside a
// name, so it is hidden from screen readers: a place that shows only the mark names the person itself.
import { cn } from "cn";
import type { PersonColour } from "@gramstock/shared/person-colour";

/** The designs' pale circles, and darker ones for a dark theme. Whole class names, so that Tailwind finds them. */
const COLOURS: Record<PersonColour, string> = {
  blue: "bg-blue-200 text-blue-950 dark:bg-blue-800 dark:text-blue-50",
  green: "bg-green-200 text-green-950 dark:bg-green-800 dark:text-green-50",
  yellow: "bg-yellow-200 text-yellow-950 dark:bg-yellow-800 dark:text-yellow-50",
  orange: "bg-orange-200 text-orange-950 dark:bg-orange-800 dark:text-orange-50",
  pink: "bg-pink-200 text-pink-950 dark:bg-pink-800 dark:text-pink-50",
  violet: "bg-violet-200 text-violet-950 dark:bg-violet-800 dark:text-violet-50",
};

const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });

/** The first letter of a name in any script, with its marks. */
function initialOf(name: string): string {
  return graphemes.segment(name).containing(0)?.segment.toUpperCase() ?? "";
}

export function PersonMark({ name, colour, className }: { name: string; colour: PersonColour; className?: string }) {
  return (
    <span data-slot="person-mark" data-colour={colour} aria-hidden="true" className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-medium", COLOURS[colour], className)}>
      {initialOf(name)}
    </span>
  );
}
