"use client";
// "Counts as fruit or vegetables" on the food form (I3): for a product that isn't a recipe's dish and for a category,
// only to a person with nutrition on (A4). It says where an answer comes from, and a guess can be confirmed. The pick is
// saved with the form.
import { skipToken, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useCatalogApi } from "./api.tsx";
import type { CatalogMessages } from "./messages.ts";

/** What the save sends to nutrition. */
export interface FoodGroupWrite {
  readonly in_group: boolean;
  readonly expected_updated_at: Timestamp | null;
}

/** In place of a query that can't be asked (nutrition isn't installed, or the food is new): it never runs. */
const NOT_ASKED = ["nutrition", "not asked"];

/** The field's state. `foodId` is the food being edited, or null for a new one; `applies` says whether it can be tagged. */
export function useFoodGroup(options: { foodId: FoodId | null; applies: boolean; justSaved: boolean }) {
  const api = useCatalogApi().nutrition;
  const settings = useQuery({
    queryKey: api?.getSettings.queryKey() ?? NOT_ASKED,
    queryFn: api === null ? skipToken : () => api.getSettings.call(),
    enabled: options.applies,
  });
  const shown = api !== null && options.applies && settings.data?.tracking === true;
  const { foodId } = options;
  const view = useQuery({
    queryKey: api === null || foodId === null ? NOT_ASKED : api.getFoodGroup.queryKey({ input: { food_id: foodId } }),
    queryFn: api === null || foodId === null ? skipToken : () => api.getFoodGroup.call({ food_id: foodId }),
    enabled: shown,
  });
  // The answer as it was when the form first read it: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof view.data>(undefined);
  if (opened === undefined && view.data !== undefined && (options.justSaved || !view.isFetching)) {
    setOpened(view.data);
  }
  const [picked, setPicked] = useState<boolean | null>(null);
  const ready = shown && (foodId === null || opened !== undefined);
  // A guess that is confirmed is a change, though the answer reads the same.
  const changes = picked !== null && (opened === undefined || opened.basis !== "own" || picked !== opened.in_group);
  return {
    ready,
    failed: shown && foodId !== null && view.isError && opened === undefined,
    retry: () => { void view.refetch(); },
    opened: opened ?? null,
    answer: picked ?? opened?.in_group ?? null,
    picked,
    pick: setPicked,
    changedElsewhere: ready && opened !== undefined && view.data !== undefined && view.data.updated_at !== opened.updated_at,
    write: ready && changes ? { in_group: picked, expected_updated_at: opened?.updated_at ?? null } : null,
  };
}

export function FoodGroupField(props: { t: CatalogMessages; group: ReturnType<typeof useFoodGroup>; foods: readonly FoodViewWire[] | undefined }) {
  const { t, group } = props;
  const name = useId();
  if (group.failed) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Alert variant="destructive">
          <AlertDescription>{t("nutrition_load_failed")}</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={group.retry}>{t("retry")}</Button>
      </div>
    );
  }
  if (!group.ready) {
    return null;
  }
  const basis = group.picked === null ? group.opened?.basis : undefined;
  const from = props.foods?.find((view) => view.food.id === group.opened?.from)?.food.name;
  return (
    <fieldset className="flex flex-col gap-2 rounded-md border p-3">
      <legend className="px-1 font-medium">{t("group_legend")}</legend>
      <div className="flex gap-4">
        {([true, false] as const).map((value) => (
          <label key={String(value)} className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" className="size-5" name={name} checked={group.answer === value} onChange={() => { group.pick(value); }} />
            {t(value ? "group_yes" : "group_no")}
          </label>
        ))}
      </div>
      {basis === "rule" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">{t("group_guess")}</p>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { group.pick(group.opened?.in_group === true); }}>{t("group_confirm")}</Button>
        </div>
      ) : null}
      {basis === "category" && from !== undefined ? <p className="text-sm">{t("group_from", { name: from })}</p> : null}
      {basis === "conflict" ? <p className="text-sm">{t("group_conflict")}</p> : null}
      <p className="text-sm text-muted-foreground">{t("group_hint")}</p>
    </fieldset>
  );
}
