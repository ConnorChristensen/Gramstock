"use client";
// The search of USDA's Foundation Foods in a loose product's nutrition box (B4). Picking a match fills the boxes; nothing is
// saved until the form is. The names are USDA's, in English.
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import type { FoodSearch, FoodSuggestion } from "@gramstock/shared/food-lookup";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import type { CatalogMessages } from "./messages.ts";

/** What a match shows before it is picked. */
const SHOWN: readonly NutrientCode[] = ["energy_kcal", "protein", "carbohydrate", "fat"];

export interface UsdaSearchProps {
  readonly t: CatalogMessages;
  readonly locale: string;
  readonly unit: EnergyUnit;
  /** The food's name, searched until something else is typed. */
  readonly name: string;
  readonly find: (text: string) => Promise<FoodSearch>;
  /** The match whose values are in the boxes. */
  readonly picked: FoodSuggestion | null;
  readonly onPick: (food: FoodSuggestion) => void;
}

export function UsdaSearch(props: UsdaSearchProps) {
  const { t, locale } = props;
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? props.name;
  const search = useMutation({ mutationFn: (words: string) => props.find(words) });
  const ask = () => {
    if (text.trim() !== "" && !search.isPending) {
      search.mutate(text.trim());
    }
  };
  const result = search.data;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <label htmlFor={id} className="text-sm font-medium">{t("usda_search_label")}</label>
      <div className="flex gap-2">
        {/* Enter searches, instead of saving the food. */}
        <Input id={id} type="search" value={text} onChange={(event) => { setTyped(event.target.value); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); ask(); } }} />
        <Button type="button" variant="outline" disabled={text.trim() === "" || search.isPending} onClick={ask}>{t("usda_search_button")}</Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("usda_search_hint")}</p>
      <div role="status" className="flex flex-col gap-2">
        {search.isPending ? <p className="text-sm">{t("usda_searching")}</p> : null}
        {result?.status === "unavailable" ? (
          <Alert variant="destructive">
            <AlertDescription>{t(`usda_${result.reason}`)}</AlertDescription>
          </Alert>
        ) : null}
        {result?.status === "found" && result.foods.length === 0 ? <p className="text-sm">{t("usda_none")}</p> : null}
        {props.picked === null || result !== undefined ? null : <p className="text-sm">{t("usda_picked", { name: props.picked.name })}</p>}
      </div>
      {result?.status !== "found" || result.foods.length === 0 ? null : (
        <ul className="flex max-h-80 flex-col divide-y overflow-y-auto">
          {result.foods.map((food) => (
            <li key={food.fdc_id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium" lang="en">{food.name}</p>
                <p className="text-muted-foreground">
                  {SHOWN.map((code) => {
                    const value = food.values.find((each) => each.code === code);
                    return `${t(`nutrient_${code}`)}: ${value === undefined ? t("nutrition_unknown") : formatNutrient(value.per_100, code === "energy_kcal" ? props.unit : "g", locale)}`;
                  }).join(" · ")}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                aria-label={t("usda_use_named", { name: food.name })}
                onClick={() => {
                  props.onPick(food);
                  search.reset();
                }}
              >
                {t("usda_use")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
