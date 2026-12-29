// What the pieces of "Log a meal" share: what the page is given, and the question at the top of it.
import { ChevronLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import type { LocalDate } from "@gramstock/shared/dates";
import type { MealSlotId, PersonId, PlanEntryId, RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import type { PersonColour } from "@gramstock/shared/person-colour";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import type { Locale, RecipesMessages } from "./messages.ts";

export const PAGE = "mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 md:p-6";

/** The plan as the shell hands it over (F1): the planner is another module, which recipes can't import. */
export interface LogMealPlan {
  readonly today: LocalDate;
  readonly slots: readonly { readonly id: MealSlotId; readonly name: string }[];
  readonly meals: readonly {
    readonly entry_id: PlanEntryId;
    readonly recipe_id: RecipeId;
    readonly slot_id: MealSlotId;
    readonly date: LocalDate;
    readonly done: boolean;
    readonly portions: readonly { readonly person_id: PersonId; readonly grams: number }[];
  }[];
  readonly people: readonly { readonly person_id: PersonId; readonly name: string; readonly colour: PersonColour }[];
}

export interface LogMealProps {
  readonly locale: Locale;
  /** The recipe to start with; null to choose one. */
  readonly recipeId: string | null;
  /** The template to start with, when there is no recipe. */
  readonly templateId: string | null;
  /** The finished weight being made of that recipe, in grams; null for the recipe's own. */
  readonly make: string | null;
  /** The planned meal of `plan` that is being cooked; null to find one of today's. */
  readonly entryId: string | null;
  /** Null without the planner: there are no meals, and one "Eaten now" amount stands for who ate. */
  readonly plan: LogMealPlan | null;
  /** Called once saved, with the day of the meal that is on the plan for it, if there is one. */
  readonly onSaved: (recipeId: RecipeId, day: LocalDate | null) => void;
}

export function LogHeader(props: { t: RecipesMessages; back: { readonly href: string; readonly label: string; readonly onLeave?: () => void } | null }) {
  const { t, back } = props;
  return (
    <div className="flex flex-col gap-1">
      {back === null ? null : (
        <a href={back.href} onClick={back.onLeave} className="inline-flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground">
          <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          {back.label}
        </a>
      )}
      <h1 className="text-2xl font-semibold">{t("log_title")}</h1>
      <p className="text-sm text-muted-foreground">{t("log_intro")}</p>
    </div>
  );
}

/** A labelled control with what it is for under it. */
export function Field(props: { label: string; htmlFor?: string; hint: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-sm">
      <label htmlFor={props.htmlFor} className="font-medium">{props.label}<span aria-hidden="true">{" *"}</span></label>
      {props.children}
      <p className="text-muted-foreground">{props.hint}</p>
    </div>
  );
}

/** What a meal can be filled from: a recipe or a template. */
export type Source = { readonly kind: "recipe"; readonly id: RecipeId } | { readonly kind: "template"; readonly id: RecipeTemplateId };

/** "What was it?" once it is answered. */
export function Chosen(props: { t: RecipesMessages; kind: Source["kind"]; name: string; clear: () => void }) {
  return (
    <div className="flex min-h-11 items-center gap-2 rounded-lg border bg-muted/50 ps-3">
      <span className="min-w-0 flex-1 font-medium break-words"><bdi>{props.name}</bdi></span>
      <Badge variant="outline">{props.t(props.kind === "recipe" ? "kind_recipe" : "template_badge")}</Badge>
      <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={props.t("log_clear")} onClick={props.clear}>
        <X className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
