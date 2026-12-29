"use client";
// What "Log a meal" reads before its form: of a recipe, asking about food past its date before anything else (D7a);
// of a template, what there is to ask of each group.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { newId, CookId, type RecipeId, type RecipeTemplateId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { errorMessage, recipesErrorOf } from "./errors.ts";
import { LogForm } from "./log-form.tsx";
import { LogHeader, PAGE, type LogMealProps, type Source } from "./log-parts.tsx";
import type { RecipesMessages } from "./messages.ts";
import { PastDateQuestions, useAnsweredMeal, useAnsweredPlan } from "./past-dates.tsx";

type Common = Pick<LogMealProps, "locale" | "plan" | "entryId" | "onSaved"> & {
  readonly t: RecipesMessages;
  readonly choose: (source: Source) => void;
  readonly clear: () => void;
};

export function LogForRecipe(props: Common & { id: RecipeId; target: number | null }) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const gate = useAnsweredPlan(props.id, props.target);
  const { plan } = gate;
  // Shown once, the form stays under a question that turns up later, so that nothing typed is lost.
  const [opened, setOpened] = useState(false);
  const [saved, setSaved] = useState(false);
  const asking = !saved && gate.state !== "ready";
  if (!opened && plan.data !== undefined && !asking) {
    setOpened(true);
  }
  // Only a read that never succeeded takes the screen away: what was typed stays while a refetch fails.
  const failed = [recipe, plan].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    return <Failed t={t} error={failed.error} retry={() => { void failed.refetch(); }} clear={props.clear} />;
  }
  if (recipe.data === undefined || plan.data === undefined) {
    return <Loading t={t} />;
  }
  return (
    <>
      {asking ? <PastDateQuestions t={t} locale={props.locale} name={recipe.data.recipe.name} back={`/recipes/${props.id}`} gate={gate} /> : null}
      {opened ? (
        <div hidden={asking} className={asking ? undefined : "contents"}>
          <LogForm {...props} from={{ kind: "recipe", view: recipe.data, target: props.target }} first={plan.data} gate={gate} onCooked={() => { setSaved(true); }} />
        </div>
      ) : null}
    </>
  );
}

/** F15: a meal from a template, which asks what went in each group. */
export function LogForTemplate(props: Common & { id: RecipeTemplateId }) {
  const { t } = props;
  const api = useRecipesApi();
  const [key] = useState(() => newId(CookId));
  const gate = useAnsweredMeal(key);
  const template = useQuery(api.recipes.getTemplate.queryOptions({ input: { id: props.id } }));
  const meal = useQuery({ ...api.recipes.templateMeal.queryOptions({ input: { id: props.id, without: gate.leave } }), placeholderData: keepPreviousData });
  const { plan } = gate;
  const failed = [template, meal, plan].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    return <Failed t={t} error={failed.error} retry={() => { void failed.refetch(); }} clear={props.clear} />;
  }
  if (template.data === undefined || meal.data === undefined || plan.data === undefined) {
    return <Loading t={t} />;
  }
  return <LogForm {...props} from={{ kind: "template", view: template.data, groups: meal.data.groups }} first={plan.data} gate={gate} onCooked={() => undefined} />;
}

/** F15: a meal that isn't a recipe or a template, or not yet: its name is typed, and its foods are added one by one. */
export function LogNamed(props: Common) {
  const { t } = props;
  const [key] = useState(() => newId(CookId));
  const gate = useAnsweredMeal(key);
  const { plan } = gate;
  if (plan.isError && plan.data === undefined) {
    return <Failed t={t} error={plan.error} retry={() => { void plan.refetch(); }} clear={null} />;
  }
  if (plan.data === undefined) {
    return <Loading t={t} />;
  }
  return <LogForm {...props} from={null} first={plan.data} gate={gate} onCooked={() => undefined} />;
}

function Failed(props: { t: RecipesMessages; error: unknown; retry: () => void; clear: (() => void) | null }) {
  const { t, error } = props;
  return (
    <section className={PAGE}>
      <LogHeader t={t} back={null} />
      <Alert variant="destructive">
        <AlertDescription>{recipesErrorOf(error) === null ? t("recipe_failed") : errorMessage(t, error, { recipe: () => "…", food: () => "…" })}</AlertDescription>
      </Alert>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.retry}>{t("retry")}</Button>
        {props.clear === null ? null : <Button type="button" variant="outline" className="h-11 px-4" onClick={props.clear}>{t("log_clear")}</Button>}
      </div>
    </section>
  );
}

function Loading(props: { t: RecipesMessages }) {
  return (
    <section className={PAGE} role="status">
      <span className="sr-only">{props.t("loading")}</span>
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-64 w-full" />
    </section>
  );
}
