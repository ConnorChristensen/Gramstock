"use client";
// What the recipe editor and the template editor have in common: the page, what is said when it can't be shown, a save that
// is stale or wrong, the bar with Save, and deleting after one confirmation.
import { ChevronLeft, CircleAlert, RefreshCw } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import type { RecipesMessages } from "./messages.ts";

export const PAGE = "mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6";
export const BOX = "rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm";
const ICON = "size-11 shrink-0 md:size-8";

export function Notice(props: { t: RecipesMessages; text: string; retry?: () => void }) {
  return (
    <section className={PAGE}>
      <Alert>
        <AlertDescription>{props.text}</AlertDescription>
      </Alert>
      {props.retry === undefined ? null : <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={props.retry}>{props.t("retry")}</Button>}
      <a href="/recipes" className="w-fit py-1 text-sm underline">{props.t("title")}</a>
    </section>
  );
}

export function EditorSkeleton({ t }: { t: RecipesMessages }) {
  return (
    <section className={PAGE} role="status">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-64 w-full" />
    </section>
  );
}

/**
 * The first read that has settled, kept as what an editor opens with. An editor copies what was read when it opens, so it
 * must not open with a cached answer that is being read again, and once open a later read must not take it away.
 */
export function useOpenedWith<View>(data: View | undefined, fetching: boolean): View | null {
  const [original, setOriginal] = useState<View | null>(null);
  if (original === null && data !== undefined && !fetching) {
    setOriginal(() => data);
  }
  return original;
}

/** A link to another address, or a button where going back stays on this one. */
export function BackLink(props: ({ href: string } | { onClick: () => void }) & { children: ReactNode }) {
  const className = "inline-flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground";
  const content = (
    <>
      <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
      {props.children}
    </>
  );
  return "href" in props ? <a href={props.href} className={className}>{content}</a> : <button type="button" className={className} onClick={props.onClick}>{content}</button>;
}

export function Required() {
  return <span aria-hidden="true" className="text-destructive">{" *"}</span>;
}

export function FieldError(props: { text: string }) {
  return <span className="text-sm text-destructive first-letter:uppercase">{props.text}</span>;
}

export function IconButton(props: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" className={ICON} aria-label={props.label} disabled={props.disabled === true} onClick={props.onClick}>
      {props.children}
    </Button>
  );
}

/** J8: someone else saved what is open. */
export function StaleNotice(props: { t: RecipesMessages; onReload: () => void }) {
  const { t } = props;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
      <RefreshCw className="size-4 shrink-0 self-start" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t("changed_title")}</p>
        <p className="text-muted-foreground">{t("changed_body")}</p>
      </div>
      <Button type="button" variant="outline" className="h-11 px-4 md:h-9" onClick={props.onReload}>{t("reload")}</Button>
    </div>
  );
}

/** Everything that has to be put right before a save, each saying where it is. */
export function ProblemList(props: { t: RecipesMessages; problems: readonly string[] }) {
  if (props.problems.length === 0) {
    return null;
  }
  return (
    <div role="alert" className="flex gap-3 rounded-lg border border-destructive p-3 text-sm text-destructive">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">{props.t("problems_title", { count: props.problems.length })}</p>
        <ul>
          {props.problems.map((problem, index) => <li key={index} className="break-words">{problem}</li>)}
        </ul>
      </div>
    </div>
  );
}

/** Stays above the phone's navigation bar, which is 3.5rem high and also stays at the bottom. */
export function SaveBar(props: { t: RecipesMessages; back: string; problems: number; saving: boolean; saved: boolean; note?: string; blocked?: boolean }) {
  const { t } = props;
  return (
    <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3 md:bottom-0 md:px-6">
      <p role="status" className="me-auto text-sm text-muted-foreground">{props.problems === 0 ? (props.note ?? "") : t("problems_bar", { count: props.problems })}</p>
      {/* Together, so that a narrow screen never puts one under the other. */}
      <div className="ms-auto flex gap-2">
        <Button asChild variant="outline" className="h-11 px-4">
          <a href={props.back}>{t("cancel")}</a>
        </Button>
        <Button type="submit" className="h-11 px-5" disabled={props.problems > 0 || props.blocked === true || props.saving || props.saved}>
          {props.saving ? t("saving") : t("save")}
        </Button>
      </div>
    </div>
  );
}

/** The delete button, which asks once before it deletes. */
export function DeleteControl(props: {
  t: RecipesMessages;
  label: string;
  name: string;
  body: string;
  /** What else the person should know before saying yes. */
  warning?: string | undefined;
  asking: boolean;
  onAsk: (asking: boolean) => void;
  deleting: boolean;
  disabled?: boolean;
  onDelete: () => void;
}) {
  const { t } = props;
  const id = useId();
  if (!props.asking) {
    return (
      <div>
        <Button type="button" variant="outline" className="h-11 px-4 text-destructive" onClick={() => { props.onAsk(true); }}>{props.label}</Button>
      </div>
    );
  }
  return (
    <div role="alertdialog" aria-labelledby={id} className="flex flex-col gap-2 rounded-md border border-destructive p-3">
      <p id={id} className="font-medium">{t("delete_title", { name: props.name })}</p>
      <p className="text-sm text-muted-foreground">{props.body}</p>
      {props.warning === undefined ? null : <p className="text-sm font-medium">{props.warning}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" className="h-11 px-4" disabled={props.deleting || props.disabled === true} onClick={props.onDelete}>
          {props.deleting ? t("deleting") : t("delete_confirm", { name: props.name })}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-4" disabled={props.deleting} onClick={() => { props.onAsk(false); }}>{t("delete_keep")}</Button>
      </div>
    </div>
  );
}
