// What the plan's nutrition parts share: the week's figures, the four marks, and the words for what is missing.
import { ORPCError } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";
import { PlannerError } from "@gramstock/planner-contract/errors";
import type { WeekNutritionViewWire } from "@gramstock/planner-contract/wire";
import type { Mark } from "@gramstock/nutrition-contract/values";
import type { LocalDate } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { usePlannerApi } from "./api.tsx";
import { useNames } from "./food-name.ts";
import type { PlannerMessages } from "./messages.ts";

/** In the order the badges are in. */
export const MARKED = ["energy_kcal", "protein", "fat", "carbohydrate"] as const;
export type Marked = (typeof MARKED)[number];

/** The week's figures; `failed` only when they should be there, so not for someone with nutrition off (A4). */
export function useWeekNutrition(start: LocalDate) {
  const api = usePlannerApi();
  const query = useQuery({ ...api.planner.getWeekNutrition.queryOptions({ input: { date: start } }), retry: false });
  const refusal = query.error instanceof ORPCError ? PlannerError.safeParse(query.error.data).data : undefined;
  return {
    // What was read before doesn't stay up once a later read is refused.
    data: query.isError ? undefined : query.data,
    failed: query.isError && refusal?.code !== "nutrition_off",
    retry: () => { void query.refetch(); },
  };
}

export function useFoodName(locale: string, data: WeekNutritionViewWire): (id: FoodId) => string {
  const names = useNames(locale);
  return (id) => {
    const label = data.foods.find((food) => food.food_id === id)?.label;
    return label === undefined ? "…" : names.meal(label);
  };
}

export function markLabel(t: PlannerMessages, code: Marked, mark: Mark): string {
  const level = mark.status === "data_missing" ? "none" : mark.status === "on" ? "on" : `${mark.status}_${mark.side ?? "over"}`;
  return t("mark_label", { nutrient: t(`nutrient_${code}`), level });
}

/** "Data missing: Pesto", or "Pesto and 2 more"; null when nothing is. */
export function missingText(t: PlannerMessages, marks: readonly (Mark | null | undefined)[], nameOf: (id: FoodId) => string): string | null {
  const [first, ...rest] = [...new Set(marks.flatMap((mark) => (mark?.status === "data_missing" ? mark.missing : [])))];
  if (first === undefined) {
    return null;
  }
  return rest.length === 0 ? t("data_missing", { name: nameOf(first) }) : t("data_missing_more", { name: nameOf(first), count: rest.length });
}
