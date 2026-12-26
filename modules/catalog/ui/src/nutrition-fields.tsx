"use client";
// The "Nutrition per 100 g" box of the food form (B3): only for a product that isn't a recipe's dish, only to a person
// with nutrition on (A4), and only where nutrition is installed. Left out, never greyed (principle 13).
import { skipToken, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { NutrientCode } from "@gramstock/nutrition-contract/nutrients";
import type { FoodValuesWire } from "@gramstock/nutrition-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useCatalogApi } from "./api.tsx";
import type { CatalogMessages } from "./messages.ts";
import { NUTRIENT_BOXES, nutrientText, readNutrients, sameNutrients, type NutrientError, type TypedNutrients } from "./nutrition-model.ts";

/** What the save sends to nutrition. */
export interface NutritionWrite {
  readonly values: ReturnType<typeof readNutrients>["values"];
  readonly expected_updated_at: Timestamp | null;
}

const NO_VALUES: FoodValuesWire["values"] = [];

/** In place of a query that can't be asked (nutrition isn't installed, or the food is new): it never runs. */
const NOT_ASKED = ["nutrition", "not asked"];

/**
 * The boxes' state. `foodId` is the food being edited, or null for a new one; `applies` says whether this food can have
 * values at all.
 */
export function useNutritionBoxes(options: { foodId: FoodId | null; applies: boolean; locale: string; justSaved: boolean }) {
  const api = useCatalogApi().nutrition;
  const settings = useQuery({
    queryKey: api?.getSettings.queryKey() ?? NOT_ASKED,
    queryFn: api === null || !options.applies ? skipToken : () => api.getSettings.call(),
  });
  const shown = api !== null && options.applies && settings.data?.tracking === true;
  const { foodId } = options;
  const values = useQuery({
    queryKey: api === null || foodId === null ? NOT_ASKED : api.getFoodValues.queryKey({ input: { food_id: foodId } }),
    queryFn: api === null || foodId === null || !shown ? skipToken : () => api.getFoodValues.call({ food_id: foodId }),
  });
  // The values as they were when the form first read them: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof values.data>(undefined);
  if (opened === undefined && values.data !== undefined && (options.justSaved || !values.isFetching)) {
    setOpened(values.data);
  }
  const [typed, setTyped] = useState<TypedNutrients>({});
  const ready = shown && (foodId === null || opened !== undefined);
  const unit = settings.data?.energy_unit ?? "kcal";
  const saved = opened?.values ?? NO_VALUES;
  return {
    shown,
    ready,
    failed: shown && foodId !== null && values.isError && opened === undefined,
    retry: () => { void values.refetch(); },
    unit,
    text: (code: NutrientCode) => typed[code] ?? nutrientText(saved.find((value) => value.code === code), code, unit, options.locale),
    type: (code: NutrientCode, text: string) => { setTyped((current) => ({ ...current, [code]: text })); },
    /** Someone else saved values since the form read them. */
    changedElsewhere: ready && opened !== undefined && values.data !== undefined && values.data.updated_at !== opened.updated_at,
    read(measure: Measure): { errors: Partial<Readonly<Record<NutrientCode, NutrientError>>>; write: NutritionWrite | null } {
      if (!ready) {
        return { errors: {}, write: null };
      }
      const read = readNutrients(typed, saved, { unit, measure, locale: options.locale });
      return { errors: read.errors, write: sameNutrients(read.values, saved) ? null : { values: read.values, expected_updated_at: opened?.updated_at ?? null } };
    },
  };
}

export function NutritionFields(props: {
  t: CatalogMessages;
  boxes: ReturnType<typeof useNutritionBoxes>;
  measure: Measure;
  errors: Partial<Readonly<Record<NutrientCode, NutrientError>>>;
  open: boolean;
  onToggle: (open: boolean) => void;
}) {
  const { t, boxes } = props;
  if (!boxes.ready && !boxes.failed) {
    return null;
  }
  return (
    // Open while a box is wrong, so the message is in sight.
    <details className="rounded-md border p-3" open={props.open || Object.keys(props.errors).length > 0} onToggle={(event) => { props.onToggle(event.currentTarget.open); }}>
      <summary className="min-h-8 cursor-pointer font-medium">{t("nutrition_legend", { unit: props.measure })}</summary>
      {boxes.failed ? (
        <div className="mt-3 flex flex-col items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>{t("nutrition_load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={boxes.retry}>{t("retry")}</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("nutrition_hint")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {NUTRIENT_BOXES.map((code) => {
              const error = props.errors[code];
              return (
                <label key={code} className="flex flex-col gap-1 text-sm font-medium">
                  <span>{t(`nutrient_${code}`)}</span>
                  <span className="flex items-center gap-2">
                    <Input inputMode="decimal" className="text-end" value={boxes.text(code)} aria-invalid={error !== undefined} onChange={(event) => { boxes.type(code, event.target.value); }} />
                    <span className="w-8 shrink-0 font-normal text-muted-foreground">{code === "energy_kcal" ? boxes.unit : "g"}</span>
                  </span>
                  {error === undefined ? null : (
                    <span role="alert" className="text-sm font-normal text-destructive">{t(`error_${error.code}`, { max: error.max })}</span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </details>
  );
}
