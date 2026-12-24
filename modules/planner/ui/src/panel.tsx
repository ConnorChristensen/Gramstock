// The panel the plan's dialogs open in, as the designs draw it: along the end side of a wide screen, over the whole
// phone's width.
import type { ReactNode } from "react";
import { Dialog, DialogContent } from "@gramstock/ui/components/dialog";

export function Panel(props: { closeLabel: string; close: () => void; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) { props.close(); } }}>
      <DialogContent
        closeLabel={props.closeLabel}
        aria-describedby={undefined}
        // Escape closes an open list first, and the panel only after it.
        onEscapeKeyDown={(event) => {
          if (event.target instanceof HTMLElement && event.target.getAttribute("aria-expanded") === "true") {
            event.preventDefault();
          }
        }}
        className="max-h-[calc(100dvh-2rem)] content-start overflow-y-auto md:top-0 md:end-0 md:start-auto md:h-dvh md:max-h-dvh md:max-w-md md:translate-x-0 md:translate-y-0 md:rounded-none md:rtl:translate-x-0 md:sm:max-w-md"
      >
        {props.children}
      </DialogContent>
    </Dialog>
  );
}
