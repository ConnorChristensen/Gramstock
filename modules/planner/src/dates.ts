// Which days a week holds (L4).
import type { WeekDay } from "@gramstock/planner-contract/records";
import { addDays } from "@gramstock/shared/dates";
import type { LocalDate } from "@gramstock/shared/dates";
import { WEEK_DAYS } from "./defaults.ts";

/** The first day of the week holding `date`, for a week starting on `start`. */
export function weekStartOf(date: LocalDate, start: WeekDay): LocalDate {
  // 0 for Monday: 1970-01-05 was one.
  const weekday = ((Math.round(Date.parse(`${date}T00:00:00.000Z`) / 86_400_000) - 4) % 7 + 7) % 7;
  return addDays(date, -((weekday - WEEK_DAYS.indexOf(start) + 7) % 7));
}
