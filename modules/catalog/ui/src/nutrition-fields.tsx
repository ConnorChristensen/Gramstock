"use client";
// The nutrition box of the food form: a product's own values (B3), or the defaults a category gives the products inside it (B5b).
// An empty box shows in grey what the food's categories give it. Not for a recipe's dish, only to a person with nutrition on
// (A4), and only where nutrition is installed. Left out, never greyed (principle 13).
import { skipToken, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { GetFoodDefaultsInput } from "@gramstock/nutrition-contract/inputs";
import type { FoodValuesWire } from "@gramstock/nutrition-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { SuggestedNutrition } from "@gramstock/shared/barcode-lookup";
import type { FoodSuggestion } from "@gramstock/shared/food-lookup";
import type { Timestamp } from "@gramstock/shared/dates";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { FoodId } from "@gramstock/shared/ids";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Alert, AlertDescription, AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useCatalogApi } from "./api.tsx";
import type { CatalogMessages } from "./messages.ts";
import { UsdaSearch } from "./usda-search.tsx";
import { inMeasure, NUTRIENT_BOXES, nutrientText, readNutrients, sameNutrients, type NutrientError, type NutrientValue, type TypedNutrients } from "./nutrition-model.ts";

/** A category above the food on the form, and how many steps up it is. */
export type CategoryAbove = GetFoodDefaultsInput["above"][number];

/** What the save sends to nutrition. */
export interface NutritionWrite {
  readonly values: ReturnType<typeof readNutrients>["values"];
  readonly expected_updated_at: Timestamp | null;
}

const NO_VALUES: FoodValuesWire["values"] = [];
const NOTHING_SUGGESTED: readonly NutrientValue[] = [];

/** In place of a query that can't be asked (nutrition isn't installed, or the food is new): it never runs. */
const NOT_ASKED = ["nutrition", "not asked"];

/**
 * The boxes' state. `foodId` is the food being edited, or null for a new one; `applies` says whether this food can have
 * values at all. `suggestion` is what a barcode lookup found, for a new food (B3): it fills the boxes nobody typed in,
 * converted by `density` when the food is measured the other way (B8a). `above` are the categories the form shows above the
 * food, whose defaults it uses (B5b); `id` is the food's ID, also before it is saved.
 */
export function useNutritionBoxes(options: { id: FoodId; foodId: FoodId | null; kind: "product" | "category"; above: readonly CategoryAbove[]; applies: boolean; locale: string; justSaved: boolean; measure: Measure; suggestion: SuggestedNutrition | null; density: number }) {
  const api = useCatalogApi().nutrition;
  const settings = useQuery({
    queryKey: api?.getSettings.queryKey() ?? NOT_ASKED,
    queryFn: api === null ? skipToken : () => api.getSettings.call(),
    // Never `skipToken` under a real key: other screens read these settings, and a refetch could take this one's options.
    enabled: options.applies,
  });
  const shown = api !== null && options.applies && settings.data?.tracking === true;
  const { foodId } = options;
  const values = useQuery({
    queryKey: api === null || foodId === null ? NOT_ASKED : api.getFoodValues.queryKey({ input: { food_id: foodId } }),
    queryFn: api === null || foodId === null ? skipToken : () => api.getFoodValues.call({ food_id: foodId }),
    enabled: shown,
  });
  // B5b: asked for the cards as they are now, so that a category put on or taken off shows what it does before saving.
  const defaultsInput = { food_id: options.id, measure: options.measure, above: [...options.above] };
  const defaults = useQuery({
    queryKey: api?.getFoodDefaults.queryKey({ input: defaultsInput }) ?? NOT_ASKED,
    queryFn: api === null ? skipToken : () => api.getFoodDefaults.call(defaultsInput),
    enabled: shown && options.above.length > 0,
  });
  const given = options.above.length === 0 ? undefined : defaults.data;
  // The values as they were when the form first read them: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof values.data>(undefined);
  if (opened === undefined && values.data !== undefined && (options.justSaved || !values.isFetching)) {
    setOpened(values.data);
  }
  const [typed, setTyped] = useState<TypedNutrients>({});
  const ready = shown && (foodId === null || opened !== undefined);
  const unit = settings.data?.energy_unit ?? "kcal";
  const stored = opened?.values ?? NO_VALUES;
  const { suggestion, measure, density } = options;
  // B4: the USDA food picked from a search. Its values, per 100 g, take the place of all others, so two sources are never mixed.
  const [picked, setPicked] = useState<FoodSuggestion | null>(null);
  const [beforePick, setBeforePick] = useState<{ readonly picked: FoodSuggestion | null; readonly typed: TypedNutrients }>({ picked: null, typed: {} });
  const saved: readonly NutrientValue[] = picked?.values.map((value) => ({ ...value, per_measure: measure === "g" ? null : "g", source: "usda_fdc" })) ?? stored;
  // Kept as the label has them, so that setting a density later corrects what is shown (B8a).
  const suggested: readonly NutrientValue[] = (picked === null ? suggestion?.values.map((value) => ({ ...value, per_measure: suggestion.per === measure ? null : suggestion.per, source: "open_food_facts" as const })) : undefined) ?? NOTHING_SUGGESTED;
  /** A box's value in the food's measure. */
  const shownValue = (code: NutrientCode) => {
    const value = saved.find((each) => each.code === code) ?? suggested.find((each) => each.code === code);
    return value === undefined ? undefined : inMeasure(value, measure, density);
  };
  /** The unit the label's values are per 100 of, while some box shows one converted. */
  const convertedFrom = NUTRIENT_BOXES.map((code) => (typed[code] === undefined ? (saved.find((each) => each.code === code) ?? suggested.find((each) => each.code === code))?.per_measure : null)).find((per) => per != null && per !== measure) ?? null;
  const textOf = (code: NutrientCode) =>
    typed[code] ?? nutrientText(shownValue(code), code, unit, options.locale);
  const conflicts = given?.conflicts ?? [];
  return {
    kind: options.kind,
    /** B5b: what the categories above give the food, for the line over the boxes. */
    inherited: {
      from: given?.from ?? [],
      conflicting: [...new Set(conflicts.flatMap((conflict) => conflict.category_ids))],
      /** Some nutrient they disagree on has no value here either. */
      unsettled: conflicts.some((conflict) => textOf(conflict.code).trim() === ""),
      otherMeasure: given?.other_measure ?? [],
      failed: defaults.isError && given === undefined && options.above.length > 0,
    },
    /** An empty box's grey text: what the categories give, or null while they give nothing at all. */
    placeholder(code: NutrientCode): string | null {
      if (given === undefined || (given.values.length === 0 && conflicts.length === 0)) {
        return null;
      }
      const value = given.values.find((each) => each.code === code);
      return value === undefined ? "" : nutrientText(inMeasure(value, measure, density), code, unit, options.locale);
    },
    shown,
    ready,
    failed: shown && foodId !== null && values.isError && opened === undefined,
    retry: () => { void values.refetch(); },
    unit,
    text: textOf,
    convertedFrom,
    /** L11: the lookup's carbohydrate, while its box is empty because nobody knows whether fibre is in it. */
    carbohydrateToCheck:
      picked !== null || suggestion?.carbohydrate_unclear == null || textOf("carbohydrate").trim() !== "" ? null : formatNutrient(inMeasure({ code: "carbohydrate", per_100: suggestion.carbohydrate_unclear, per_measure: suggestion.per, source: "open_food_facts" }, measure, density).per_100, "g", options.locale),
    picked,
    take: (food: FoodSuggestion) => {
      setBeforePick({ picked, typed });
      setPicked(food);
      setTyped({});
    },
    undoTake: () => {
      setPicked(beforePick.picked);
      setTyped(beforePick.typed);
    },
    type: (code: NutrientCode, text: string) => { setTyped((current) => ({ ...current, [code]: text })); },
    /** Someone else saved values since the form read them. */
    changedElsewhere: ready && opened !== undefined && values.data !== undefined && values.data.updated_at !== opened.updated_at,
    read(): { errors: Partial<Readonly<Record<NutrientCode, NutrientError>>>; write: NutritionWrite | null } {
      if (!ready) {
        return { errors: {}, write: null };
      }
      const read = readNutrients(typed, saved, { unit, measure: options.measure, locale: options.locale, density, typedSource: options.kind === "category" ? "manual" : "label" }, suggested);
      return { errors: read.errors, write: sameNutrients(read.values, stored) ? null : { values: read.values, expected_updated_at: opened?.updated_at ?? null } };
    },
  };
}

/** The lines over the boxes: what they are for, and what the categories above do to the empty ones (B5b). */
function Explanation(props: { t: CatalogMessages; boxes: ReturnType<typeof useNutritionBoxes>; measure: Measure; locale: string; loose: boolean; nameOf: (id: FoodId) => string }) {
  const { t, boxes, measure } = props;
  const { from, conflicting, unsettled, otherMeasure, failed } = boxes.inherited;
  const category = boxes.kind === "category";
  const names = (ids: readonly FoodId[]) => new Intl.ListFormat(props.locale).format(ids.map(props.nameOf));
  // A loose product has no package to copy from.
  const first = category ? t("nutrition_first_category") : props.loose ? null : t("nutrition_first_product");
  const lines =
    conflicting.length > 0
      ? [first, unsettled ? null : t("nutrition_conflict_settled", { names: names(conflicting) })]
      : from.length > 0
        ? [category ? first : null, t(category ? "nutrition_from_category" : "nutrition_from_product", { names: names(from) })]
        : otherMeasure.length > 0
          ? [first, t("nutrition_other_measure", { names: names(otherMeasure), count: otherMeasure.length, unit: measure === "g" ? "ml" : "g" })]
          : category
            ? [first, t("nutrition_empty_category")]
            : [t(props.loose ? "nutrition_hint_loose" : "nutrition_hint")];
  const text = lines.filter((line) => line !== null).join(" ");
  return (
    <>
      {conflicting.length > 0 && unsettled ? (
        <Alert className="border-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertTitle>{t("nutrition_conflict_title")}</AlertTitle>
          <AlertDescription className="text-inherit">{t(category ? "nutrition_conflict_category" : "nutrition_conflict_product", { names: names(conflicting) })}</AlertDescription>
        </Alert>
      ) : null}
      {failed ? (
        <Alert variant="destructive">
          <AlertDescription>{t("nutrition_defaults_failed")}</AlertDescription>
        </Alert>
      ) : null}
      {text === "" ? null : <p className="text-sm text-muted-foreground">{text}</p>}
    </>
  );
}

export function NutritionFields(props: {
  t: CatalogMessages;
  boxes: ReturnType<typeof useNutritionBoxes>;
  measure: Measure;
  errors: Partial<Readonly<Record<NutrientCode, NutrientError>>>;
  /** Null until the person opened or closed it: open then for a category, and while categories conflict. */
  open: boolean | null;
  onToggle: (open: boolean) => void;
  locale: string;
  /** B4: for a loose product or a category, its name, to search USDA's foods by; null for any other food. */
  searchFor: string | null;
  nameOf: (id: FoodId) => string;
}) {
  const { t, boxes } = props;
  const checkId = useId();
  const { foodSearch } = useCatalogApi();
  if (!boxes.ready && !boxes.failed) {
    return null;
  }
  const category = boxes.kind === "category";
  return (
    // Open while a box is wrong, so the message is in sight.
    <details className="rounded-md border p-3" open={(props.open ?? (category || (boxes.inherited.conflicting.length > 0 && boxes.inherited.unsettled))) || Object.keys(props.errors).length > 0} onToggle={(event) => { props.onToggle(event.currentTarget.open); }}>
      <summary className="min-h-8 cursor-pointer font-medium">{t(category ? "nutrition_legend_category" : "nutrition_legend", { unit: props.measure })}</summary>
      {boxes.failed ? (
        <div className="mt-3 flex flex-col items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>{t("nutrition_load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={boxes.retry}>{t("retry")}</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <Explanation t={t} boxes={boxes} measure={props.measure} locale={props.locale} loose={!category && props.searchFor !== null} nameOf={props.nameOf} />
          {props.searchFor === null || foodSearch === undefined ? null : <UsdaSearch t={t} locale={props.locale} unit={boxes.unit} name={props.searchFor} find={foodSearch} picked={boxes.picked} onPick={boxes.take} onUndo={boxes.undoTake} />}
          {boxes.convertedFrom === null ? null : <p className="text-sm text-muted-foreground">{t("nutrition_converted", { from: boxes.convertedFrom, unit: props.measure })}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {NUTRIENT_BOXES.map((code) => {
              const error = props.errors[code];
              const inherited = boxes.placeholder(code);
              const check = code === "carbohydrate" ? boxes.carbohydrateToCheck : null;
              return (
                <div key={code} className="flex flex-col gap-1">
                <label className="flex flex-col gap-1 text-sm font-medium">
                  <span>{t(`nutrient_${code}`)}</span>
                  <span className="flex items-center gap-2">
                    <Input inputMode="decimal" className="text-end" value={boxes.text(code)} placeholder={inherited === "" ? t("nutrition_unknown") : inherited ?? undefined} aria-invalid={error !== undefined} aria-describedby={check === null ? undefined : checkId} onChange={(event) => { boxes.type(code, event.target.value); }} />
                    <span className="w-8 shrink-0 font-normal text-muted-foreground">{code === "energy_kcal" ? boxes.unit : "g"}</span>
                  </span>
                  {error === undefined ? null : (
                    <span role="alert" className="text-sm font-normal text-destructive">{t(`error_${error.code}`, { max: error.max })}</span>
                  )}
                </label>
                {/* Outside the label, so it describes the box and is not part of its name. */}
                {check === null ? null : (
                  <p id={checkId} className="rounded-md border border-amber-500 bg-amber-100 p-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
                    {t("nutrition_carbohydrate_check", { amount: check })}
                  </p>
                )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </details>
  );
}
