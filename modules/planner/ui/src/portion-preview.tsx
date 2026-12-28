// What a meal's portions would come to as it stands in the panel (F3), and why one can't be worked out.
import { skipToken, useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import type { PreviewPortionsInput } from "@gramstock/planner-contract/inputs";
import type { SlotRecord } from "@gramstock/planner-contract/records";
import { usePlannerApi } from "./api.tsx";
import { useNames } from "./food-name.ts";
import { longWeekday } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";
import type { Previewed } from "./portions.tsx";

/** `input` is null while there is no meal to ask about yet. */
export function usePortionPreview(input: PreviewPortionsInput | null) {
  const api = usePlannerApi();
  const query = useQuery(api.planner.previewPortions.queryOptions({ input: input ?? skipToken, placeholderData: (previous) => previous }));
  return {
    people: input === null ? undefined : query.data?.people,
    /** What is shown isn't yet what this meal comes to. */
    waiting: input !== null && (query.isPending || query.isPlaceholderData),
    error: input === null ? null : query.error,
  };
}

export function WhyNot(props: { t: PlannerMessages; locale: string; name: string; slots: readonly SlotRecord[]; unbalanced: NonNullable<Previewed[number]["unbalanced"]> }) {
  const { t, locale, unbalanced } = props;
  const names = useNames(locale);
  const nutrients = unbalanced.codes.map((code) => t(`nutrient_${code}`).toLocaleLowerCase(locale));
  const slot = props.slots.find((row) => row.id === unbalanced.slot_id)?.name ?? "";
  return (
    <p role="alert" className="flex gap-2 text-destructive">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">
        {t("unbalanced_before", { name: props.name })}{" "}
        <a href={`/foods/${unbalanced.food_id}`} className="underline"><bdi>{names.meal(unbalanced.label)}</bdi></a>
        {t("unbalanced_after", { day: longWeekday(unbalanced.date, locale), slot: slot.toLocaleLowerCase(locale), nutrients: new Intl.ListFormat(locale, { type: "conjunction" }).format(nutrients) })}
      </span>
    </p>
  );
}
