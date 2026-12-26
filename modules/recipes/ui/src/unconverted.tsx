"use client";
// A pasted recipe that isn't converted yet (E9a): each line as it was pasted with the food found for it, the steps
// with their lines, and the original to copy. Nothing is calculated from it, so there is no weight, stock or cooking.
import { Copy } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { IngredientWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { BackLink, BOX } from "./editor-parts.tsx";
import { BesideFood, FoodButton, useFoodPanel, type FoodPanelContents } from "./food-panel.tsx";
import { useFoodName } from "./foods.ts";
import { ingredientNotes } from "./ingredient-notes.ts";
import { cookedDay } from "./last-cooked.ts";
import type { Locale, RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";
const CARD = "rounded-xl border";

interface Props extends FoodPanelContents {
  readonly t: RecipesMessages;
  readonly locale: Locale;
  readonly view: RecipeViewWire;
  readonly foods: readonly FoodViewWire[];
  readonly action?: ReactNode;
}

export function Unconverted(props: Props) {
  const { t, locale, view } = props;
  const nameOf = useFoodName(locale);
  const panel = useFoodPanel();
  const { chosen, choose } = panel;
  const foods = new Map<FoodId, FoodViewWire>(props.foods.map((food) => [food.food.id, food]));
  const chosenView = chosen === null ? undefined : foods.get(chosen);
  const imported = cookedDay(view.recipe.created_at, locale);

  const about = (row: IngredientWire) => {
    const food = row.food_id === null ? undefined : foods.get(row.food_id);
    return (
      <>
        {row.food_id === null ? (
          <span className="block font-medium">{t("not_in_foods")}</span>
        ) : (
          <FoodButton id={row.food_id} name={food === undefined ? "…" : nameOf(food)} chosen={chosen} onChoose={choose} className="flex font-medium" />
        )}
        {ingredientNotes(t, row, food).map((note) => (
          <span key={note} className="block text-muted-foreground break-words">{note}</span>
        ))}
      </>
    );
  };

  const page = (
    <section className={PAGE}>
      <BackLink href="/recipes">{t("title")}</BackLink>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold break-words">{view.recipe.name}</h1>
            <Badge variant="outline">{t("not_converted")}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {imported.kind === "on" ? t("imported_on", { date: imported.date }) : t(imported.kind === "today" ? "imported_today" : "imported_yesterday")} {t("never_cooked_sentence")}
          </p>
          <a href={`/foods/${view.recipe.output_food_id}`} className="w-fit py-1 text-sm underline">{t("dish_link", { name: view.recipe.name })}</a>
        </div>
        <div className="flex flex-wrap gap-2">{props.action}</div>
      </div>
      <div className={`${CARD} p-4`}>
        <h2 className="font-medium">{t("not_converted_title")}</h2>
        <p className="text-sm text-muted-foreground">{t("not_converted_body")}</p>
      </div>
      <div className="@container">
        <div className="grid items-start gap-4 @min-[44rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3">
              <h2 className="font-medium">{t("ingredients")}</h2>
              <CopyOriginal t={t} text={`${view.recipe.original_ingredients ?? ""}\n\n${view.recipe.original_steps ?? ""}`} />
            </div>
            {view.ingredients.length === 0 ? (
              <p className="border-t p-4 text-sm text-muted-foreground">{t("no_ingredients")}</p>
            ) : (
              <ul className="divide-y border-t text-sm">
                {view.ingredients.map((row) => (
                  <li key={row.id} className={`px-4 py-2.5 ${row.food_id !== null && row.food_id === chosen ? "bg-muted" : ""}`}>
                    <p className="break-words" dir="auto">{row.original_text}</p>
                    <div className="mt-1">{about(row)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={`${CARD} p-4`}>
            <h2 className="mb-2 font-medium">{t("steps")}</h2>
            <ol className="flex flex-col divide-y">
              {view.steps.map((step, index) => {
                const own = view.ingredients.filter((row) => row.step_id === step.id);
                return (
                  <li key={step.id} className="flex gap-3 py-3">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">{index + 1}</span>
                    <div className="flex min-w-0 flex-1 flex-col gap-3">
                      {own.length === 0 ? null : (
                        <ul aria-label={t("step_ingredients", { number: index + 1 })} className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                          {own.map((row) => <li key={row.id} className="break-words" dir="auto">{row.original_text}</li>)}
                        </ul>
                      )}
                      <p className="text-sm leading-relaxed break-words whitespace-pre-line" dir="auto">{step.text}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );

  return <BesideFood t={t} panel={panel} name={chosenView === undefined ? "" : nameOf(chosenView)} food={props.food} stock={props.stock}>{page}</BesideFood>;
}

/** Puts the original on the clipboard. A browser gives that only to a secure page, so else it is shown to copy by hand. */
function CopyOriginal(props: { t: RecipesMessages; text: string }) {
  const { t } = props;
  const [state, setState] = useState<"ready" | "copied" | "shown">("ready");
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11 px-4 md:h-9"
        onClick={() => {
          // There is no clipboard at all on a page served without HTTPS.
          void Promise.resolve()
            .then(() => navigator.clipboard.writeText(props.text))
            .then(() => { setState("copied"); }, () => { setState("shown"); });
        }}
      >
        <Copy className="size-4" aria-hidden="true" />
        {t("copy_original")}
      </Button>
      <p role="status" className="w-full text-sm text-muted-foreground">{state === "copied" ? t("copied") : state === "shown" ? t("copy_by_hand") : ""}</p>
      {state === "shown" ? <textarea readOnly className={`${BOX} min-h-40 w-full`} dir="auto" aria-label={t("copy_original")} value={props.text} onFocus={(event) => { event.target.select(); }} /> : null}
    </>
  );
}
