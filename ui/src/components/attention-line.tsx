// One line under Home's "Needs attention" (H2), the same whichever module puts it there. It has no words of its own.
import type { ReactNode } from "react";

/** A list item that links to the list behind it, with a badge at its end. */
export function AttentionLine(props: { href: string; title: ReactNode; detail: ReactNode; badge?: ReactNode }) {
  return (
    <li>
      <a href={props.href} className="flex min-h-14 items-center gap-3 px-4 py-2 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium break-words">{props.title}</span>
          <span className="text-sm text-muted-foreground">{props.detail}</span>
        </span>
        {props.badge}
      </a>
    </li>
  );
}
