"use client";
// What the identity cards share: the card itself, how it looks while it is being read or couldn't be, and the
// line with "Saved" and the Save button, as the other settings cards have them.
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import type { IdentityMessages } from "./messages.ts";

export const cardClass = "flex flex-col gap-3 rounded-xl border p-4";

/** The card before there is anything to show: loading, or a read that never succeeded. */
export function PendingCard({ t, title, failed, retry }: { t: IdentityMessages; title: string; failed: boolean; retry: () => void }) {
  return (
    <section className={cardClass}>
      <h2 className="font-semibold">{title}</h2>
      {failed ? (
        <>
          <Alert variant="destructive">
            <AlertDescription>{t("load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={retry}>{t("retry")}</Button>
        </>
      ) : (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-24 w-full" />
        </div>
      )}
    </section>
  );
}

/** Shown when what the card was opened with has changed since: saving would be refused (ERD rule 6.12). */
export function ChangedSinceOpened({ t, reload }: { t: IdentityMessages; reload: () => void }) {
  return (
    <Alert>
      <AlertDescription>
        <div className="flex flex-col gap-2">
          <p>{t("changed_since_opened")}</p>
          <div>
            <Button type="button" variant="outline" className="h-11 px-4" onClick={reload}>{t("reload")}</Button>
          </div>
        </div>
      </AlertDescription>
    </Alert>
  );
}

export function Failure({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function SaveLine({ t, saved, saving, disabled }: { t: IdentityMessages; saved: boolean; saving: boolean; disabled: boolean }) {
  return (
    <div className="flex items-center justify-end gap-3">
      <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
        {saved ? (
          <>
            <Check className="size-4" aria-hidden="true" />
            {t("saved")}
          </>
        ) : null}
      </span>
      <Button type="submit" variant="outline" className="h-11 px-4" disabled={saving || disabled}>{t(saving ? "saving" : "save")}</Button>
    </div>
  );
}
