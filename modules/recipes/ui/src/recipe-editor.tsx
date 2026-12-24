"use client";
// The recipe editor (E1, E2, E3, E5): name, finished weight, and steps that each hold what goes in at that moment. The recipe is
// saved whole under one version; categories typed for the first time are made just before it (B16). Steps and ingredients are
// moved with buttons, and on a wide screen by dragging their handles too.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronLeft, CircleAlert, GripVertical, Plus, RefreshCw, X } from "lucide-react";
import { useId, useMemo, useState, type DragEvent, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { FoodId as FoodIdSchema, newId, RecipeId, type FoodId, type RecipeIngredientId, type RecipeStepId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import {
  addLine,
  addStep,
  draftOf,
  emptyDraft,
  lineNeighbour,
  MAX_INGREDIENTS,
  MAX_NAME,
  MAX_NOTE,
  MAX_STEPS,
  MAX_STEP_TEXT,
  moveLine,
  moveStep,
  newFood,
  newFoods,
  readDraft,
  removeLine,
  removeStep,
  setLine,
  setNewMeasure,
  setStepText,
  type Draft,
  type Line,
  type Problem,
  type ProblemCode,
  type Step,
} from "./editor-model.ts";
import { errorMessage, recipesErrorOf, type Names } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import { unitSymbol } from "./format.ts";
import { FoodPicker, type FoodChoice } from "./food-picker.tsx";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:p-6";
const ICON = "size-11 shrink-0 md:size-8";
const BOX = "rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm";

export interface RecipeEditorProps {
  readonly locale: Locale;
  /** Left out for a new recipe. The ID is the route's text, so a wrong one is shown as not found. */
  readonly recipeId?: string | undefined;
  readonly onSaved: (recipeId: RecipeId) => void;
  readonly onDeleted: () => void;
}

export function RecipeEditor(props: RecipeEditorProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  // "Reload" starts the editor afresh from what is stored now.
  const [generation, setGeneration] = useState(0);
  const reload = () => { setGeneration((value) => value + 1); };
  if (props.recipeId === undefined) {
    return <Editor key={generation} {...props} t={t} original={null} latest={null} onReload={reload} />;
  }
  const id = RecipeId.safeParse(props.recipeId);
  return id.success ? <Loader key={generation} {...props} t={t} id={id.data} onReload={reload} /> : <Notice t={t} text={t("recipe_missing")} />;
}

function Notice(props: { t: RecipesMessages; text: string; retry?: () => void }) {
  return (
    <section className={PAGE}>
      <Alert>
        <AlertDescription>{props.text}</AlertDescription>
      </Alert>
      {props.retry === undefined ? null : <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={props.retry}>{props.t("retry")}</Button>}
      <a href="/recipes" className="w-fit py-1 text-sm underline">{props.t("title")}</a>
    </section>
  );
}

function Loader(props: RecipeEditorProps & { t: RecipesMessages; id: RecipeId; onReload: () => void }) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  // The editor copies what was read when it opens, so it must not open with a cached answer that is being read again. Once open,
  // a later read must not take it away: the first settled read is kept as the original.
  const [original, setOriginal] = useState<RecipeViewWire | null>(null);
  if (original === null && recipe.data !== undefined && !recipe.isFetching) {
    setOriginal(recipe.data);
  }
  if (original === null) {
    if (recipe.isError && recipe.data === undefined) {
      return recipesErrorOf(recipe.error)?.code === "recipe_not_found" ? (
        <Notice t={t} text={t("recipe_missing")} />
      ) : (
        <Notice t={t} text={t("recipe_failed")} retry={() => { void recipe.refetch(); }} />
      );
    }
    return (
      <section className={PAGE} role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </section>
    );
  }
  if (original.recipe.archived_at !== null) {
    return <Notice t={t} text={t("recipe_deleted")} />;
  }
  return <Editor {...props} original={original} latest={recipe.data ?? original} />;
}

type Dragged = { readonly kind: "step"; readonly id: RecipeStepId } | { readonly kind: "line"; readonly id: RecipeIngredientId };

/** What a row needs to show and change itself. */
interface Shared {
  readonly t: RecipesMessages;
  readonly draft: Draft;
  readonly change: (next: (draft: Draft) => Draft) => void;
  readonly problems: readonly Problem[];
  /** A refusal that belongs to one food's lines (a loop). */
  readonly refused: { readonly food: FoodId; readonly message: string } | null;
  readonly views: ReadonlyMap<FoodId, FoodViewWire>;
  readonly labelOf: (view: FoodViewWire) => string;
  readonly choices: readonly FoodChoice[];
  readonly foodsLoading: boolean;
  readonly foodsFailed: boolean;
  /** Categories already made by a save that stopped further on. */
  readonly made: ReadonlySet<FoodId>;
  readonly dragged: Dragged | null;
  readonly onDrag: (item: Dragged | null) => void;
}

function Editor(props: RecipeEditorProps & { t: RecipesMessages; original: RecipeViewWire | null; latest: RecipeViewWire | null; onReload: () => void }) {
  const { t, locale, original } = props;
  const api = useRecipesApi();
  const queryClient = useQueryClient();
  const labelOf = useFoodName(locale);
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => (original === null ? emptyDraft() : draftOf(original, locale)));
  // The IDs are chosen once, so saving twice never makes two recipes (ERD rule 6.8).
  const [recipeId] = useState<RecipeId>(() => original?.recipe.id ?? newId(RecipeId));
  const [dishId] = useState<FoodId>(() => original?.recipe.output_food_id ?? newId(FoodIdSchema));
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [made, setMade] = useState<ReadonlySet<FoodId>>(new Set());
  const [dragged, setDragged] = useState<Dragged | null>(null);
  // The step or line just added, which takes the focus where it is typed on: a step's "Add an ingredient", a line's food box.
  // Any other change forgets it, so that a line moved to another step, which is drawn anew, doesn't take the focus back.
  const [added, setAdded] = useState<RecipeStepId | RecipeIngredientId | null>(null);
  const change = (next: (current: Draft) => Draft) => {
    setFailure(null);
    setAdded(null);
    setDraft(next);
  };

  const listed = useQuery(api.catalog.listFoods.queryOptions());
  // The foods on the lines, deleted ones too: a deleted one has to be named and replaced.
  const used = [...new Set(draft.steps.flatMap((step) => step.lines).flatMap((line) => (line.food === null || (line.food.kind === "new" && !made.has(line.food.id)) ? [] : [line.food.id])))].sort();
  const lookedUp = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: used } }), enabled: used.length > 0, placeholderData: keepPreviousData });
  const views = new Map<FoodId, FoodViewWire>([...(listed.data ?? []), ...(lookedUp.data ?? [])].map((view) => [view.food.id, view]));
  const archived = new Set([...views.values()].filter((view) => view.food.archived_at !== null).map((view) => view.food.id));

  const choices: FoodChoice[] = [
    // A category typed for one line can be chosen on the next.
    ...newFoods(draft).filter((food) => !views.has(food.id)).map((food): FoodChoice => ({ food, kind: "category", label: food.name })),
    ...(listed.data ?? [])
      .filter((view) => view.food.id !== dishId)
      .map((view): FoodChoice => ({ food: { kind: "existing", id: view.food.id }, kind: view.kind, label: labelOf(view) })),
  ];

  const read = readDraft(draft, archived);
  const problems = read.ok ? [] : read.problems;
  // Nothing is called wrong before Save is pressed, except what is wrong with what is already stored.
  const shown = submitted ? problems : problems.filter((problem) => problem.code === "food_archived");

  // The names to say a refusal with.
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  const names: Names = {
    recipe: (other) => (other === recipeId ? draft.name.trim() : ((recipes.data ?? []).find((summary) => summary.recipe.id === other)?.recipe.name ?? "…")),
    food: (food) => {
      const view = views.get(food);
      return view === undefined ? "…" : labelOf(view);
    },
  };
  const refusal = recipesErrorOf(failure);
  const loop = refusal?.code === "recipe_loop" ? refusal.path.find((link) => link.recipe_id === recipeId) : undefined;
  const failureText = failure === null ? null : errorMessage(t, failure, names);
  const refused = loop === undefined || failureText === null ? null : { food: loop.food_id, message: failureText };

  const save = useMutation({
    mutationFn: async () => {
      if (!read.ok) {
        return;
      }
      for (const food of newFoods(draft)) {
        if (!made.has(food.id)) {
          await api.catalog.createFood.call({ kind: "category", id: food.id, name: food.name, measure: food.measure, parents: [] });
          setMade((current) => new Set([...current, food.id]));
        }
      }
      if (original === null) {
        await api.recipes.createRecipe.call({ id: recipeId, output_food_id: dishId, ...read.value });
      } else {
        await api.recipes.updateRecipe.call({ id: recipeId, expected_updated_at: original.recipe.updated_at, ...read.value });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      props.onSaved(recipeId);
    },
    onError: async (error) => {
      setFailure(error);
      // A food may have been deleted, or the recipe changed: read again, so the lines and the notice say so.
      await queryClient.invalidateQueries();
    },
  });

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const remove = useMutation({
    mutationFn: async () => {
      await api.recipes.archiveRecipe.call({ id: recipeId });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      props.onDeleted();
    },
    onError: (error) => {
      setConfirmingDelete(false);
      setFailure(error);
    },
  });
  const usedBy = (recipes.data ?? []).filter((summary) => summary.recipe.id !== recipeId && summary.food_ids.includes(dishId)).map((summary) => summary.recipe.name);

  // J8: someone else saved the recipe while this was open. Saving would be refused, so say so now. This editor's own save is not.
  const own = save.isPending || save.isSuccess || remove.isPending || remove.isSuccess;
  const stale = !own && original !== null && props.latest !== null && props.latest.recipe.updated_at !== original.recipe.updated_at;
  const problemText = (problem: Problem): string => {
    const said = sayProblem(t, problem.code);
    switch (problem.at) {
      case "name":
        return t("problem_in_name", { problem: said });
      case "weight":
        return t("problem_in_weight", { problem: said });
      case "recipe":
        return said;
      case "step":
        return t("problem_in_step", { step: problem.step, problem: said });
      case "line": {
        const view = problem.food === null ? undefined : views.get(problem.food);
        const pending = newFoods(draft).find((food) => food.id === problem.food);
        const food = view === undefined ? pending?.name : labelOf(view);
        return food === undefined ? t("problem_in_new_line", { step: problem.step, number: problem.line, problem: said }) : t("problem_in_line", { step: problem.step, food, problem: said });
      }
    }
  };
  const nameProblem = shown.find((problem) => problem.at === "name");
  const weightProblem = shown.find((problem) => problem.at === "weight");
  const shared: Shared = { t, draft, change, problems: shown, refused, views, labelOf, choices, foodsLoading: listed.data === undefined, foodsFailed: listed.isError, made, dragged, onDrag: setDragged };
  const back = original === null ? "/recipes" : `/recipes/${recipeId}`;

  return (
    <form
      noValidate
      className="flex min-h-full flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        setFailure(null);
        if (read.ok && !save.isPending && !save.isSuccess) {
          save.mutate();
        }
      }}
    >
      <section className={`${PAGE} flex-1`}>
        <div className="flex flex-col gap-1">
          <a href={back} className="inline-flex min-h-8 w-fit items-center gap-1 text-sm text-muted-foreground">
            <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            {original === null ? t("title") : original.recipe.name}
          </a>
          <h1 className="text-2xl font-semibold break-words">{original === null ? t("title_new") : t("title_edit", { name: original.recipe.name })}</h1>
          <p className="text-sm text-muted-foreground">{t("required_note")}</p>
        </div>
        {stale ? (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
            <RefreshCw className="size-4 shrink-0 self-start" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{t("changed_title")}</p>
              <p className="text-muted-foreground">{t("changed_body")}</p>
            </div>
            <Button type="button" variant="outline" className="h-11 px-4 md:h-9" onClick={props.onReload}>{t("reload")}</Button>
          </div>
        ) : null}
        {shown.length === 0 ? null : (
          <div role="alert" className="flex gap-3 rounded-lg border border-destructive p-3 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium">{t("problems_title", { count: shown.length })}</p>
              <ul>
                {shown.map((problem, index) => <li key={index} className="break-words">{problemText(problem)}</li>)}
              </ul>
            </div>
          </div>
        )}
        {failureText === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>
              {failureText}
              {made.size > 0 ? <span className="mt-1 block">{t("save_partly")}</span> : null}
            </AlertDescription>
          </Alert>
        )}

        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor={`${id}-name`} className="font-medium">
              {t("name_label")}
              <Required />
            </label>
            <Input id={`${id}-name`} className="h-11" autoFocus={original === null} aria-required="true" aria-invalid={nameProblem !== undefined} value={draft.name} onChange={(event) => { const name = event.target.value; change((current) => ({ ...current, name })); }} />
            <span className="text-muted-foreground">{t("name_hint")}</span>
            {nameProblem === undefined ? null : <FieldError text={sayProblem(t, nameProblem.code)} />}
          </div>
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor={`${id}-weight`} className="font-medium">{t("weight_label")}</label>
            <div className="relative w-40">
              <Input id={`${id}-weight`} className="h-11 pe-8 text-end" inputMode="decimal" disabled={draft.noCooking} aria-invalid={weightProblem !== undefined} value={draft.noCooking ? "" : draft.weight} onChange={(event) => { const weight = event.target.value; change((current) => ({ ...current, weight })); }} />
              <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true">{"g"}</span>
            </div>
            <span className="text-muted-foreground">{t("weight_hint")}</span>
            {weightProblem === undefined ? null : <FieldError text={sayProblem(t, weightProblem.code)} />}
            <label className="flex min-h-11 items-center gap-2 font-medium md:min-h-8">
              <input type="checkbox" className="size-5" checked={draft.noCooking} onChange={(event) => { const noCooking = event.target.checked; change((current) => ({ ...current, noCooking })); }} />
              {t("no_cooking")}
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <h2 className="font-semibold">
              {t("steps_and_ingredients")}
              <Required />
            </h2>
            <p className="text-sm text-muted-foreground">{t("steps_hint")}</p>
          </div>
          {draft.steps.map((step, index) => <StepCard key={step.id} {...shared} step={step} index={index} added={added} onAdd={setAdded} />)}
          <div>
            <Button type="button" variant="outline" className="h-11 px-4" disabled={draft.steps.length >= MAX_STEPS} onClick={() => { const next = addStep(draft); change(() => next); setAdded(next.steps.at(-1)?.id ?? null); }}>
              <Plus className="size-4" aria-hidden="true" />
              {t("add_step")}
            </Button>
          </div>
        </div>

        {original === null ? null : confirmingDelete ? (
          <div role="alertdialog" aria-labelledby={`${id}-delete`} className="flex flex-col gap-2 rounded-md border border-destructive p-3">
            <p id={`${id}-delete`} className="font-medium">{t("delete_title", { name: original.recipe.name })}</p>
            <p className="text-sm text-muted-foreground">{t("delete_body")}</p>
            {usedBy.length === 0 ? null : <p className="text-sm font-medium">{t("delete_used_by", { count: usedBy.length, names: new Intl.ListFormat(locale).format(usedBy) })}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" className="h-11 px-4" disabled={remove.isPending || recipes.data === undefined} onClick={() => { remove.mutate(); }}>
                {remove.isPending ? t("deleting") : t("delete_confirm", { name: original.recipe.name })}
              </Button>
              <Button type="button" variant="outline" className="h-11 px-4" disabled={remove.isPending} onClick={() => { setConfirmingDelete(false); }}>{t("delete_keep")}</Button>
            </div>
          </div>
        ) : (
          <div>
            <Button type="button" variant="outline" className="h-11 px-4 text-destructive" onClick={() => { setConfirmingDelete(true); }}>{t("delete_recipe")}</Button>
          </div>
        )}
      </section>

      {/* Above the phone's navigation bar, which is 3.5rem high and also stays at the bottom. */}
      <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3 md:bottom-0 md:px-6">
        <p role="status" className="me-auto text-sm text-muted-foreground">{shown.length === 0 ? "" : t("problems_bar", { count: shown.length })}</p>
        <Button asChild variant="outline" className="h-11 px-4">
          <a href={back}>{t("cancel")}</a>
        </Button>
        <Button type="submit" className="h-11 px-5" disabled={shown.length > 0 || save.isPending || save.isSuccess}>
          {save.isPending ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}

function Required() {
  return <span aria-hidden="true" className="text-destructive">{" *"}</span>;
}

function FieldError(props: { text: string }) {
  return <span className="text-sm text-destructive first-letter:uppercase">{props.text}</span>;
}

/** A problem in words, without saying where it is. */
function sayProblem(t: RecipesMessages, code: ProblemCode): string {
  switch (code) {
    case "name_required":
      return t("error_name_required");
    case "name_too_long":
      return t("error_name_too_long", { max: MAX_NAME });
    case "weight_invalid":
      return t("error_weight_invalid");
    case "no_steps":
      return t("error_no_steps");
    case "too_many_steps":
      return t("error_too_many_steps", { max: MAX_STEPS });
    case "too_many_ingredients":
      return t("error_too_many_ingredients", { max: MAX_INGREDIENTS });
    case "text_required":
      return t("error_text_required");
    case "text_too_long":
      return t("error_text_too_long", { max: MAX_STEP_TEXT });
    case "food_required":
      return t("error_food_required");
    case "food_archived":
      return t("error_food_archived");
    case "amount_required":
      return t("error_amount_required");
    case "amount_invalid":
      return t("error_amount_invalid");
    case "note_too_long":
      return t("error_note_too_long", { max: MAX_NOTE });
  }
}

/** The handle a row is dragged by, on wide screens only: phones use the buttons. */
function Handle(props: { label: string; item: Dragged; onDrag: (item: Dragged | null) => void }) {
  return (
    <span
      draggable
      title={props.label}
      className="flex size-8 shrink-0 cursor-grab items-center justify-center text-muted-foreground max-md:hidden"
      onDragStart={(event) => {
        props.onDrag(props.item);
        // Firefox starts no drag without data.
        event.dataTransfer.setData("text/plain", props.item.id);
        event.dataTransfer.effectAllowed = "move";
        const row = event.currentTarget.closest("[data-drag-row]");
        if (row !== null) {
          event.dataTransfer.setDragImage(row, 0, 0);
        }
      }}
      onDragEnd={() => { props.onDrag(null); }}
    >
      <GripVertical className="size-4" aria-hidden="true" />
    </span>
  );
}

/** Makes a place take what is dragged, if it is of its kind. */
function dropZone(dragged: Dragged | null, kind: Dragged["kind"], drop: (item: Dragged) => void) {
  return {
    onDragOver: (event: DragEvent) => {
      if (dragged?.kind === kind) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    onDrop: (event: DragEvent) => {
      if (dragged?.kind === kind) {
        event.preventDefault();
        event.stopPropagation();
        drop(dragged);
      }
    },
  };
}

function IconButton(props: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" className={ICON} aria-label={props.label} disabled={props.disabled === true} onClick={props.onClick}>
      {props.children}
    </Button>
  );
}

function StepCard(props: Shared & { step: Step; index: number; added: RecipeStepId | RecipeIngredientId | null; onAdd: (id: RecipeIngredientId | null) => void }) {
  const { t, step, index, change, draft } = props;
  const number = index + 1;
  const problem = props.problems.find((other) => other.at === "step" && other.stepId === step.id);
  const lineCount = draft.steps.reduce((sum, other) => sum + other.lines.length, 0);
  return (
    <div role="group" aria-label={t("step_title", { number })} data-drag-row className="rounded-xl border" {...dropZone(props.dragged, "step", (item) => { if (item.kind === "step") { change((current) => moveStep(current, item.id, index)); } })}>
      <div className="flex items-center gap-1 rounded-t-xl border-b bg-muted/50 py-1 ps-4 pe-2">
        <h3 className="me-auto text-sm font-medium">{t("step_title", { number })}</h3>
        <Handle label={t("step_drag", { number })} item={{ kind: "step", id: step.id }} onDrag={props.onDrag} />
        <IconButton label={t("step_up", { number })} disabled={index === 0} onClick={() => { change((current) => moveStep(current, step.id, index - 1)); }}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("step_down", { number })} disabled={index === draft.steps.length - 1} onClick={() => { change((current) => moveStep(current, step.id, index + 1)); }}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("step_remove", { number })} onClick={() => { change((current) => removeStep(current, step.id)); }}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col lg:border-e" {...dropZone(props.dragged, "line", (item) => { if (item.kind === "line") { change((current) => moveLine(current, item.id, step.id, Number.MAX_SAFE_INTEGER)); } })}>
          {step.lines.length === 0 ? (
            <p className="p-4 pb-0 text-sm text-muted-foreground">{t("step_empty")}</p>
          ) : (
            <ul aria-label={t("step_ingredients", { number })} className="flex flex-col divide-y">
              {step.lines.map((line, at) => <LineRow key={line.id} {...props} line={line} at={at} focusFood={line.id === props.added} />)}
            </ul>
          )}
          <div className="p-2">
            <Button type="button" variant="ghost" className="h-11 px-3" aria-label={t("add_ingredient_to", { number })} autoFocus={step.id === props.added} disabled={lineCount >= MAX_INGREDIENTS} onClick={() => { const next = addLine(props.draft, step.id); change(() => next); props.onAdd(next.steps.find((other) => other.id === step.id)?.lines.at(-1)?.id ?? null); }}>
              <Plus className="size-4" aria-hidden="true" />
              {t("add_ingredient")}
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-1 p-4 max-lg:border-t">
          <textarea
            className={`${BOX} min-h-24 w-full flex-1 resize-y`}
            aria-label={t("step_text_label", { number })}
            aria-required="true"
            aria-invalid={problem !== undefined}
            value={step.text}
            onChange={(event) => { const text = event.target.value; change((current) => setStepText(current, step.id, text)); }}
          />
          {problem === undefined ? null : <FieldError text={sayProblem(t, problem.code)} />}
        </div>
      </div>
    </div>
  );
}

function LineRow(props: Shared & { step: Step; line: Line; at: number; focusFood: boolean }) {
  const { t, step, line, at, change, draft, views } = props;
  const view = line.food === null ? undefined : views.get(line.food.id);
  const chosen = line.food === null ? "" : view !== undefined ? props.labelOf(view) : line.food.kind === "new" ? line.food.name : "…";
  const name = chosen === "" ? t("unnamed_ingredient", { number: at + 1 }) : chosen;
  const isNew = line.food?.kind === "new" && !props.made.has(line.food.id);
  const problems = props.problems.filter((problem) => problem.at === "line" && problem.lineId === line.id);
  const bad = (...codes: ProblemCode[]) => problems.some((problem) => codes.includes(problem.code));
  const refused = props.refused !== null && line.food?.id === props.refused.food ? props.refused.message : null;
  const up = lineNeighbour(draft, line.id, -1);
  const down = lineNeighbour(draft, line.id, 1);
  const set = (patch: Partial<Omit<Line, "id">>) => { change((current) => setLine(current, line.id, patch)); };
  const move = (to: ReturnType<typeof lineNeighbour>) => {
    if (to !== null) {
      change((current) => moveLine(current, line.id, to.stepId, to.index));
    }
  };
  return (
    <li data-drag-row className="flex flex-col gap-2 p-3" {...dropZone(props.dragged, "line", (item) => { if (item.kind === "line") { change((current) => moveLine(current, item.id, step.id, at)); } })}>
      <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
        <div className="flex items-center">
          <Handle label={t("line_drag", { name })} item={{ kind: "line", id: line.id }} onDrag={props.onDrag} />
          <IconButton label={t("line_up", { name })} disabled={up === null} onClick={() => { move(up); }}>
            <ArrowUp className="size-4" aria-hidden="true" />
          </IconButton>
          <IconButton label={t("line_down", { name })} disabled={down === null} onClick={() => { move(down); }}>
            <ArrowDown className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="min-w-0 basis-full max-md:order-1 md:flex-1 md:basis-0">
          <FoodPicker
            t={t}
            chosen={chosen}
            autoFocus={props.focusFood}
            isNew={isNew}
            invalid={bad("food_required", "food_archived") || refused !== null}
            choices={props.choices}
            loading={props.foodsLoading}
            failed={props.foodsFailed}
            onChoose={(food) => { set({ food }); }}
            onCreate={(typed) => { set({ food: newFood(typed) }); }}
          />
        </div>
        <Input className="h-11 w-20 shrink-0 text-end max-md:order-2 md:h-9" inputMode="decimal" aria-label={t("amount_label", { name })} aria-invalid={bad("amount_required", "amount_invalid")} value={line.amount} onChange={(event) => { set({ amount: event.target.value }); }} />
        {/* A food's own unit, since nothing is converted yet. A category made here is given one (B16). */}
        {line.food?.kind === "new" && isNew ? (
          <select
            className={`${BOX} h-11 w-16 shrink-0 py-0 max-md:order-2 md:h-9`}
            aria-label={t("unit_label", { name })}
            value={line.food.measure}
            onChange={(event) => { const id = line.food?.id; const measure = event.target.value === "ml" ? "ml" : "g"; if (id !== undefined) { change((current) => setNewMeasure(current, id, measure)); } }}
          >
            <option value="g">{"g"}</option>
            <option value="ml">{"ml"}</option>
          </select>
        ) : (
          <span className="w-8 shrink-0 text-sm text-muted-foreground max-md:order-2">{view === undefined ? (line.food?.kind === "new" ? unitSymbol(line.food.measure) : "") : unitSymbol(view.food.measure)}</span>
        )}
        <div className="ms-auto">
          <IconButton label={t("line_remove", { name })} onClick={() => { change((current) => removeLine(current, line.id)); }}>
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
          <input type="checkbox" className="size-5" checked={line.optional} onChange={(event) => { set({ optional: event.target.checked }); }} />
          {t("optional")}
        </label>
        <Input className="h-11 min-w-40 flex-1 md:h-9" aria-label={t("note_label", { name })} aria-invalid={bad("note_too_long")} placeholder={t("note_placeholder")} value={line.note} onChange={(event) => { set({ note: event.target.value }); }} />
      </div>
      {problems.map((problem) => <FieldError key={problem.code} text={sayProblem(t, problem.code)} />)}
      {refused === null ? null : <FieldError text={refused} />}
    </li>
  );
}
