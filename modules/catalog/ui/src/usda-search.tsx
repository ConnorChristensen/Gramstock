"use client";
// The search of USDA's Foundation Foods in the nutrition box of a loose product (B4) or a category (B5b): a button that opens a
// panel, which searches as the person types. Picking a match fills the boxes and closes it; nothing is saved until the form is.
import { skipToken, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { EnergyUnit } from "@gramstock/nutrition-contract/records";
import type { FoodSearch, FoodSuggestion } from "@gramstock/shared/food-lookup";
import { formatNutrient } from "@gramstock/shared/format-nutrient";
import type { NutrientCode } from "@gramstock/shared/nutrient-code";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import type { CatalogMessages } from "./messages.ts";

/** What a match shows before it is picked. */
const SHOWN: readonly NutrientCode[] = ["energy_kcal", "protein", "fat", "carbohydrate"];

/** How long typing rests before a search is sent. */
const PAUSE_MS = 300;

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
  /** Puts back what was in the boxes before the pick. */
  readonly onUndo: () => void;
}

export function UsdaSearch(props: UsdaSearchProps) {
  const { t } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      {open ? (
        <Panel {...props} onClose={() => { setOpen(false); }} />
      ) : (
        <Button type="button" variant="outline" className="h-11 self-start px-4" onClick={() => { setOpen(true); }}>
          <Search aria-hidden="true" />
          {t("usda_open")}
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm empty:hidden">
        {props.picked === null || open ? null : (
          <>
            <p role="status">{t("usda_picked", { name: props.picked.name })}</p>
            <button type="button" className="min-h-11 font-medium underline" onClick={props.onUndo}>{t("usda_undo")}</button>
          </>
        )}
      </div>
    </>
  );
}

function Panel(props: UsdaSearchProps & { readonly onClose: () => void }) {
  const { t, locale } = props;
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const text = (typed ?? props.name).trim();
  const [asked, setAsked] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => { setAsked(text); }, PAUSE_MS);
    return () => { clearTimeout(timer); };
  }, [text]);
  const search = useQuery({ queryKey: ["usda foods", asked], queryFn: asked === "" ? skipToken : () => props.find(asked) });
  // An answer to what was typed before is not shown as one to what is typed now.
  const result = text === "" || text !== asked ? undefined : search.data;
  const foods = result?.status === "found" ? result.foods : [];
  const says =
    text === "" ? t("usda_type")
    : search.isError && text === asked ? null
    : result === undefined ? t("usda_searching")
    : result.status === "unavailable" ? null
    : foods.length === 0 ? t("usda_none")
    : t("usda_found", { count: foods.length });
  const problem = result?.status === "unavailable" ? result.reason : search.isError && text === asked ? "network" : null;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{t("usda_search_label")}</label>
        <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("usda_close")} onClick={props.onClose}><X aria-hidden="true" /></Button>
      </div>
      {/* Enter searches at once, instead of saving the food. */}
      <Input id={id} autoComplete="off" autoFocus value={typed ?? props.name} aria-describedby={`${id}-hint`} onChange={(event) => { setTyped(event.target.value); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setAsked(text); } }} />
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("usda_search_hint")}</p>
      {problem === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{t(`usda_${problem}`)}</AlertDescription>
        </Alert>
      )}
      {foods.length === 0 ? null : (
        <ul aria-label={t("usda_results")} className="flex max-h-80 flex-col divide-y overflow-y-auto border-t">
          {foods.map((food) => (
            <li key={food.fdc_id} className="py-1">
              <button
                type="button"
                className="flex min-h-11 w-full flex-col justify-center rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted"
                onClick={() => {
                  props.onPick(food);
                  props.onClose();
                }}
              >
                <span className="font-medium break-words" lang="en">{food.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {SHOWN.map((code) => {
                    const value = food.values.find((each) => each.code === code);
                    const amount = value === undefined ? t("nutrition_unknown").toLocaleLowerCase(locale) : formatNutrient(value.per_100, code === "energy_kcal" ? props.unit : "g", locale);
                    // Energy is told by its unit.
                    return code === "energy_kcal" && value !== undefined ? amount : `${t(`nutrient_${code}`).toLocaleLowerCase(locale)} ${amount}`;
                  }).join(", ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="text-sm text-muted-foreground">{says}</p>
    </div>
  );
}
