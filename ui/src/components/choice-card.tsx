import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** One way to go on, as a whole card that is a link: an icon, a title and a sentence about it. */
export function ChoiceCard(props: { href: string; icon: ReactNode; title: string; body: string }) {
  return (
    <a href={props.href} className="flex items-center gap-4 rounded-xl border p-4 outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="shrink-0 text-muted-foreground" aria-hidden="true">{props.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{props.title}</span>
        <span className="block text-sm text-muted-foreground">{props.body}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
    </a>
  );
}
