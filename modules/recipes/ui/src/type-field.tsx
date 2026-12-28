"use client";
// The box both editors choose a type in (E1): the four side by side, none chosen until one is.
import { useId } from "react";
import { RecipeType } from "@gramstock/recipes-contract/records";
import { FieldError, Required } from "./editor-parts.tsx";
import type { RecipesMessages } from "./messages.ts";

export const TYPE_LABELS = { main: "type_main", side: "type_side", snack: "type_snack", ingredient: "type_ingredient" } as const;
export const RECIPE_TYPES = RecipeType.options;

export function TypeField(props: { t: RecipesMessages; value: RecipeType | null; problem: string | undefined; onChange: (type: RecipeType) => void }) {
  const { t } = props;
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span id={id} className="font-medium">
        {t("type_label")}
        <Required />
      </span>
      <div role="group" aria-labelledby={id} aria-describedby={`${id}-hint`} className={`flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5 ${props.problem === undefined ? "" : "ring-2 ring-destructive"}`}>
        {RECIPE_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={props.value === type}
            className="min-h-11 rounded-md px-3 font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm md:min-h-8"
            onClick={() => { props.onChange(type); }}
          >
            {t(TYPE_LABELS[type])}
          </button>
        ))}
      </div>
      <span id={`${id}-hint`} className="text-muted-foreground">{t("type_hint")}</span>
      {props.problem === undefined ? null : <FieldError text={props.problem} />}
    </div>
  );
}
