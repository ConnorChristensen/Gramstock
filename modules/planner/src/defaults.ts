// What a household's plan starts with: the meal slots in its language (L8), and the first day of the week that is
// usual in its country (L4). Both are the household's to change afterwards.
import { z } from "zod";
import type { WeekDay } from "@gramstock/planner-contract/records";

const SLOT_NAMES = {
  en: ["Breakfast", "Lunch", "Dinner", "Snacks"],
  nl: ["Ontbijt", "Lunch", "Avondeten", "Snacks"],
} as const;

export function defaultSlotNames(locale: string): readonly string[] {
  return new Intl.Locale(locale).language === "nl" ? SLOT_NAMES.nl : SLOT_NAMES.en;
}

/** `Intl`'s days are numbered from Monday as 1. */
export const WEEK_DAYS: readonly WeekDay[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const WeekInfo = z.object({ firstDay: z.int().min(1).max(7) });

/** The week's first day in a country, as the runtime's locale data has it; Monday where it has none. */
export function usualWeekStart(country: string): WeekDay {
  const locale = new Intl.Locale("und", { region: country });
  // A method in some runtimes and a property in others, and in neither TypeScript's types.
  const method: unknown = Reflect.get(locale, "getWeekInfo");
  const info: unknown = typeof method === "function" ? Reflect.apply(method, locale, []) : Reflect.get(locale, "weekInfo");
  const parsed = WeekInfo.safeParse(info);
  return (parsed.success ? WEEK_DAYS[parsed.data.firstDay - 1] : undefined) ?? "mon";
}
