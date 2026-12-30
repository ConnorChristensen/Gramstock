// When a recipe was last cooked, as a person says it: today, yesterday, or the day, with the year once it isn't
// this one. The day is the browser's.
import type { RecipesMessages } from "./messages.ts";

export type CookedDay = { readonly kind: "today" | "yesterday" } | { readonly kind: "on"; readonly date: string };

export function cookedDay(cookedAt: string, locale: string, now: Date = new Date()): CookedDay {
  const at = new Date(cookedAt);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (at.toDateString() === now.toDateString()) {
    return { kind: "today" };
  }
  if (at.toDateString() === yesterday.toDateString()) {
    return { kind: "yesterday" };
  }
  return { kind: "on", date: new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: at.getFullYear() === now.getFullYear() ? undefined : "numeric" }).format(at) };
}

/** The sentence on a recipe's page. */
export function lastCookedSentence(t: RecipesMessages, cookedAt: string, locale: string): string {
  const day = cookedDay(cookedAt, locale);
  return day.kind === "on" ? t("last_cooked_on", { date: day.date }) : t(day.kind === "today" ? "last_cooked_today" : "last_cooked_yesterday");
}

/** K7: when a recipe was imported with AI, on its page. */
export function importedSentence(t: RecipesMessages, importedAt: string, locale: string): string {
  const day = cookedDay(importedAt, locale);
  return day.kind === "on" ? t("ai_imported_on", { date: day.date }) : t(day.kind === "today" ? "ai_imported_today" : "ai_imported_yesterday");
}

/** The cell in the list, under "Last cooked". */
export function lastCookedCell(t: RecipesMessages, cookedAt: string | null, locale: string): string {
  if (cookedAt === null) {
    return t("never_cooked");
  }
  const day = cookedDay(cookedAt, locale);
  return day.kind === "on" ? day.date : t(day.kind);
}
