"use client";
// What is done with a planned meal (F8, F8a): a recipe is cooked on the recipes module's screens, reached by
// link; leftovers and foods are marked eaten here, asking first about food past its date (D7a). Either can be
// undone.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CookingPot, Undo2 } from "lucide-react";
import { useId, useState } from "react";
import type { EatPlan } from "@gramstock/planner-contract/meal-workflows";
import type { MealWire } from "@gramstock/planner-contract/wire";
import { CookId, newId, type FoodId, type PackageId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { usePlannerApi } from "./api.tsx";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { useNames } from "./food-name.ts";
import { longDay } from "./format.ts";
import type { PlannerMessages } from "./messages.ts";

interface ActionProps {
  readonly t: PlannerMessages;
  readonly locale: string;
  readonly meal: MealWire;
  readonly close: () => void;
}

/** `unsaved`: what is typed in the panel differs from the plan, which these act on. */
export function MealActions(props: ActionProps & { unsaved: boolean }) {
  const { t, meal } = props;
  if (meal.done) {
    return meal.kind === "cook" ? <UndoCooked {...props} /> : <UndoEaten {...props} />;
  }
  if (props.unsaved) {
    return <p className="text-sm text-muted-foreground">{t("save_first")}</p>;
  }
  if (meal.kind === "cook") {
    if (meal.recipe_id === null || meal.label.deleted) {
      return null;
    }
    return meal.unconverted ? <ConvertFirst {...props} recipe={meal.recipe_id} /> : <Cook {...props} recipe={meal.recipe_id} />;
  }
  if (meal.kind === "from_batch" && meal.cook_id === null) {
    return <p className="text-sm text-muted-foreground">{t("error_batch_not_cooked")}</p>;
  }
  return <Eat {...props} />;
}

function Cook(props: ActionProps & { recipe: string }) {
  const { t, meal } = props;
  const make = meal.batch_g === null || meal.batch_g === 0 ? "" : `make=${String(meal.batch_g)}&`;
  const query = `?${make}meal=${meal.id}&date=${meal.date}`;
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild className="h-11 px-4">
        <a href={`/recipes/${props.recipe}/cook${query}`}>
          <CookingPot className="size-4" aria-hidden="true" />
          {t("start_cooking")}
        </a>
      </Button>
      <Button asChild variant="outline" className="h-11 px-4">
        <a href={`/log?recipe=${props.recipe}&${query.slice(1)}`}>
          <Check className="size-4" aria-hidden="true" />
          {t("cooked")}
        </a>
      </Button>
    </div>
  );
}

/** E9a: a recipe that isn't converted can't be cooked, so Cook opens its editor, which returns to this meal. */
function ConvertFirst(props: ActionProps & { recipe: string }) {
  const { t, meal } = props;
  return (
    <Button asChild className="h-11 w-fit px-4">
      <a href={`/recipes/${props.recipe}/edit?meal=${meal.id}&date=${meal.date}`}>
        <CookingPot className="size-4" aria-hidden="true" />
        {t("start_cooking")}
      </a>
    </Button>
  );
}

type Old = EatPlan["packages"][number];

function Eat(props: ActionProps) {
  const { t, meal } = props;
  const api = usePlannerApi();
  const queries = useQueryClient();
  // Sent twice, it eats once.
  const [eatenId] = useState(() => newId(CookId));
  // The packages past their date the person is being asked about; null before they are.
  const [asking, setAsking] = useState<readonly Old[] | null>(null);
  const [answers, setAnswers] = useState<ReadonlyMap<PackageId, boolean>>(new Map());
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plan = useMutation(api.planner.planEat.mutationOptions());
  const eat = useMutation(api.planner.eat.mutationOptions());

  /** Eats, unless a package past its date hasn't been answered for. */
  const go = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const use = [...answers].filter(([, yes]) => yes).map(([id]) => id);
      const without = [...answers].filter(([, yes]) => !yes).map(([id]) => id);
      const { packages } = await plan.mutateAsync({ id: meal.id, without });
      const unasked = packages.filter((entry) => entry.past !== null && !use.includes(entry.package_id));
      if (unasked.length > 0) {
        setAsking([...(asking ?? []), ...unasked]);
        setTried(false);
        return;
      }
      await eat.mutateAsync({ id: meal.id, eaten_id: eatenId, without, past_date_ok: use });
      await queries.invalidateQueries();
      props.close();
    } catch (error) {
      setFailure(errorMessage(t, error));
      await queries.invalidateQueries();
    } finally {
      setBusy(false);
    }
  };
  const unanswered = (asking ?? []).filter((entry) => !answers.has(entry.package_id));

  return (
    <div className="flex flex-col gap-2">
      {asking === null ? null : <PastQuestions t={t} locale={props.locale} packages={asking} answers={answers} tried={tried} answer={(id, yes) => { setAnswers(new Map(answers).set(id, yes)); }} />}
      <Button
        type="button"
        className="h-11 w-fit px-4"
        disabled={busy}
        onClick={() => {
          if (unanswered.length > 0) {
            setTried(true);
            return;
          }
          void go();
        }}
      >
        <Check className="size-4" aria-hidden="true" />
        {t("eaten")}
      </Button>
      {failure === null ? null : <Failure>{failure}</Failure>}
    </div>
  );
}

/** D7a: whether to use each package past its date. Nothing is picked beforehand. */
function PastQuestions(props: { t: PlannerMessages; locale: string; packages: readonly Old[]; answers: ReadonlyMap<PackageId, boolean>; tried: boolean; answer: (id: PackageId, yes: boolean) => void }) {
  const { t, locale } = props;
  const api = usePlannerApi();
  const names = useNames(locale);
  const group = useId();
  const ids: FoodId[] = [...new Set(props.packages.map((entry) => entry.product_id))].sort();
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids } }));
  const nameOf = (id: FoodId) => {
    const food = (foods.data ?? []).find((view) => view.food.id === id);
    return food === undefined ? "…" : names.food(food);
  };
  return (
    <>
      <p className="text-sm font-medium">{t("past_title")}</p>
      {props.packages.map((entry) => (
        <fieldset key={entry.package_id} className="flex flex-col gap-1 rounded-xl border p-3 text-sm">
          <legend className="sr-only">{nameOf(entry.product_id)}</legend>
          <p aria-hidden="true" className="font-medium break-words"><bdi>{nameOf(entry.product_id)}</bdi></p>
          <p className="text-muted-foreground">{entry.date === null ? t("past_no_date") : t("past_date", { date: entry.date_origin === "default" ? t("date_estimated", { date: longDay(entry.date, locale) }) : longDay(entry.date, locale) })}</p>
          <div className="flex flex-wrap gap-x-6">
            {([true, false] as const).map((use) => (
              <label key={String(use)} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="radio" name={`${group}-${entry.package_id}`} className="size-5 accent-primary" checked={props.answers.get(entry.package_id) === use} onChange={() => { props.answer(entry.package_id, use); }} />
                {t(use ? "past_use" : "past_leave")}
              </label>
            ))}
          </div>
          {props.tried && !props.answers.has(entry.package_id) ? <p role="alert" className="text-destructive">{t("past_choose")}</p> : null}
        </fieldset>
      ))}
    </>
  );
}

function UndoButton(props: { label: string; busy: boolean; undo: () => void }) {
  return (
    <Button type="button" variant="outline" className="h-11 w-fit px-4" disabled={props.busy} onClick={props.undo}>
      <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
      {props.label}
    </Button>
  );
}

function UndoCooked(props: ActionProps) {
  const { t, meal } = props;
  const api = usePlannerApi();
  const queries = useQueryClient();
  const check = useQuery({ ...api.recipes.checkUndo.queryOptions({ input: { cook_id: meal.cook_id ?? newId(CookId) } }), enabled: meal.cook_id !== null });
  const undo = useMutation(api.recipes.undoCook.mutationOptions({ onSuccess: props.close, onSettled: () => queries.invalidateQueries() }));
  const cook_id = meal.cook_id;
  if (check.data === undefined || cook_id === null) {
    return null;
  }
  const { blocked } = check.data;
  if (blocked !== null) {
    return <p className="text-sm text-muted-foreground">{t(blocked.code === "cook_leftovers_touched" ? "undo_blocked_leftovers" : "error_undo_blocked")}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <UndoButton label={t("undo_cooked")} busy={undo.isPending} undo={() => { undo.mutate({ cook_id }); }} />
      {undo.isError ? <Failure>{t("error_other")}</Failure> : null}
    </div>
  );
}

function UndoEaten(props: ActionProps) {
  const { t, meal } = props;
  const api = usePlannerApi();
  const queries = useQueryClient();
  const check = useQuery(api.planner.checkUndoEat.queryOptions({ input: { id: meal.id } }));
  const undo = useMutation(api.planner.undoEat.mutationOptions({ onSuccess: props.close, onSettled: () => queries.invalidateQueries() }));
  if (check.data === undefined) {
    return null;
  }
  if (check.data.blocked !== null) {
    return <p className="text-sm text-muted-foreground">{t("error_undo_blocked")}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <UndoButton label={t("undo_eaten")} busy={undo.isPending} undo={() => { undo.mutate({ id: meal.id }); }} />
      {undo.error === null ? null : <Failure>{errorMessage(t, undo.error)}</Failure>}
    </div>
  );
}
