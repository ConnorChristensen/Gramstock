"use client";
// The recipe editor (E1, E2, E3, E5): name, finished weight, and steps that each hold what goes in at that moment. The recipe is
// saved whole under one version; categories typed for the first time are made just before it (B16). Steps and ingredients are
// moved with buttons, and on a wide screen by dragging their handles too.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, GripVertical, Plus, Sparkles, X } from "lucide-react";
import { useId, useMemo, useState, type DragEvent } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { FoodId as FoodIdSchema, newId, RecipeId, type FoodId, type RecipeIngredientId, type RecipeStepId } from "@gramstock/shared/ids";
import { Alert, AlertDescription, AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { TimerFields } from "./timer-fields.tsx";
import { useRecipesApi } from "./api.tsx";
import {
  addLine,
  addStep,
  chooseFood,
  draftOf,
  draftOfImport,
  emptyDraft,
  isUnfinished,
  lineNeighbour,
  MAX_INGREDIENTS,
  MAX_NAME,
  MAX_NOTE,
  MAX_STEPS,
  MAX_STEP_TEXT,
  mayMean,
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
  setStepTimers,
  MAX_TIMER_NAME,
  type Draft,
  type Line,
  type LineFood,
  type Problem,
  type ProblemCode,
  type Step,
} from "./editor-model.ts";
import { BackLink, BOX, DeleteControl, EditorSkeleton, FieldError, IconButton, Notice, PAGE, ProblemList, Required, SaveBar, StaleNotice, useOpenedWith } from "./editor-parts.tsx";
import { errorMessage, recipesErrorOf, type Names } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import { unitSymbol } from "./format.ts";
import { FoodPicker, type FoodChoice } from "./food-picker.tsx";
import type { ImportedRecipe } from "./imported.ts";
import type { AiSource } from "@gramstock/recipes-contract/inputs";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import { TypeField } from "./type-field.tsx";

export interface RecipeEditorProps {
  readonly locale: Locale;
  /** Left out for a new recipe. The ID is the route's text, so a wrong one is shown as not found. */
  readonly recipeId?: string | undefined;
  /** `unconverted`: a pasted line still lacks its food or amount (E9a). */
  readonly onSaved: (recipeId: RecipeId) => void;
  readonly onDeleted: () => void;
  /** K7: what a new recipe opens with, the text it was read from, and the way back to it. */
  readonly imported?: { readonly recipe: ImportedRecipe; readonly source: AiSource; readonly onBack: () => void } | undefined;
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

function Loader(props: RecipeEditorProps & { t: RecipesMessages; id: RecipeId; onReload: () => void }) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const original = useOpenedWith<RecipeViewWire>(recipe.data, recipe.isFetching);
  if (original === null) {
    if (recipe.isError && recipe.data === undefined) {
      return recipesErrorOf(recipe.error)?.code === "recipe_not_found" ? (
        <Notice t={t} text={t("recipe_missing")} />
      ) : (
        <Notice t={t} text={t("recipe_failed")} retry={() => { void recipe.refetch(); }} />
      );
    }
    return <EditorSkeleton t={t} />;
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
  readonly locale: string;
  readonly unconverted: boolean;
  /** K7: the form was filled in by AI. */
  readonly fromAi: boolean;
  readonly showOriginals: boolean;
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
  const { t, locale, original, imported } = props;
  const api = useRecipesApi();
  const queryClient = useQueryClient();
  const labelOf = useFoodName(locale);
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => (original !== null ? draftOf(original, locale) : imported !== undefined ? draftOfImport(imported.recipe, locale) : emptyDraft()));
  // The IDs are chosen once, so saving twice never makes two recipes (ERD rule 6.8).
  const [recipeId] = useState<RecipeId>(() => original?.recipe.id ?? newId(RecipeId));
  const [dishId] = useState<FoodId>(() => original?.recipe.output_food_id ?? newId(FoodIdSchema));
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [made, setMade] = useState<ReadonlySet<FoodId>>(new Set());
  const [dragged, setDragged] = useState<Dragged | null>(null);
  // The line just added, with a step or on its own, whose food box takes the focus.
  // Any other change forgets it, so that a line moved to another step, which is drawn anew, doesn't take the focus back.
  const [added, setAdded] = useState<RecipeIngredientId | null>(null);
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
    ...newFoods(draft).filter((food) => !views.has(food.id)).map((food): FoodChoice => ({ food, kind: "category", label: food.name, name: food.name })),
    ...(listed.data ?? [])
      .filter((view) => view.food.id !== dishId)
      .map((view): FoodChoice => ({ food: { kind: "existing", id: view.food.id }, kind: view.kind, label: labelOf(view), name: view.food.name })),
  ];

  // E9a: pasted lines can wait for their food and amount.
  const unconverted = original?.recipe.unconverted === true;
  const waiting = unconverted ? draft.steps.flatMap((step) => step.lines).filter(isUnfinished).length : 0;
  const pasted = draft.steps.some((step) => step.original !== null || step.lines.some((line) => line.original !== null));
  const [showOriginals, setShowOriginals] = useState(true);
  const read = readDraft(draft, archived, unconverted);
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
        // Only a pasted line can lack a food or an amount, and a new recipe has none.
        const ingredients = read.value.ingredients.flatMap((row) => (row.food_id === null || row.amount === null ? [] : [{ ...row, food_id: row.food_id, amount: row.amount }]));
        if (imported === undefined) {
          await api.recipes.createRecipe.call({ id: recipeId, output_food_id: dishId, ...read.value, ingredients });
        } else {
          // K7: each step and line is saved with what it was read from.
          const steps = new Map(draft.steps.map((step) => [step.id, step]));
          const lines = new Map(draft.steps.flatMap((step) => step.lines).map((line) => [line.id, line]));
          await api.recipes.createRecipe.call({
            id: recipeId,
            output_food_id: dishId,
            ...read.value,
            steps: read.value.steps.map((step) => ({ ...step, original_text: steps.get(step.id)?.original ?? null })),
            ingredients: ingredients.map((row) => {
              const line = lines.get(row.id);
              return { ...row, original_text: line?.original ?? null, original_amount: line?.measured?.amount ?? null, original_unit: line?.measured?.unit ?? null };
            }),
            ai_import: imported.source,
          });
        }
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
      case "type":
        return t("problem_in_type", { problem: said });
      case "weight":
        return t("problem_in_weight", { problem: said });
      case "recipe":
        return said;
      case "timer":
        return t("problem_in_step", { step: problem.step, problem: said });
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
  const typeProblem = shown.find((problem) => problem.at === "type");
  const weightProblem = shown.find((problem) => problem.at === "weight");
  const shared: Shared = { t, locale, unconverted, showOriginals, draft, change, problems: shown, refused, views, labelOf, choices, foodsLoading: listed.data === undefined, foodsFailed: listed.isError, made, dragged, onDrag: setDragged, fromAi: imported !== undefined };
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
          {imported === undefined ? <BackLink href={back}>{original === null ? t("title") : original.recipe.name}</BackLink> : <BackLink onClick={imported.onBack}>{t("ai_back")}</BackLink>}
          <h1 className="text-2xl font-semibold break-words">{original === null ? t("title_new") : t("title_edit", { name: original.recipe.name })}</h1>
          <p className="text-sm text-muted-foreground">{t("required_note")}</p>
        </div>
        {imported === undefined ? null : (
          <Alert>
            <Sparkles aria-hidden="true" />
            <AlertTitle>{"url" in imported.source ? t("ai_filled_title_link", { site: new URL(imported.source.url).host }) : t("ai_filled_title")}</AlertTitle>
            <AlertDescription>{t("ai_filled_body")}{newFoods(draft).length === 0 ? "" : ` ${t("ai_new_categories", { count: newFoods(draft).length })}`}</AlertDescription>
          </Alert>
        )}
        {stale ? <StaleNotice t={t} onReload={props.onReload} /> : null}
        <ProblemList t={t} problems={shown.map(problemText)} />
        {failureText === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>
              {failureText}
              {made.size > 0 ? <span className="mt-1 block">{t("save_partly")}</span> : null}
            </AlertDescription>
          </Alert>
        )}

        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor={`${id}-name`} className="font-medium">
              {t("name_label")}
              <Required />
            </label>
            <Input id={`${id}-name`} className="h-11" autoFocus={original === null && imported === undefined} aria-required="true" aria-invalid={nameProblem !== undefined} value={draft.name} onChange={(event) => { const name = event.target.value; change((current) => ({ ...current, name })); }} />
            <span className="text-muted-foreground">{t("name_hint")}</span>
            {nameProblem === undefined ? null : <FieldError text={sayProblem(t, nameProblem.code)} />}
          </div>
          <TypeField t={t} value={draft.type} problem={typeProblem === undefined ? undefined : sayProblem(t, typeProblem.code)} onChange={(type) => { change((current) => ({ ...current, type })); }} />
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor={`${id}-weight`} className="font-medium">{t("weight_label")}</label>
            <div className="relative w-40">
              <Input id={`${id}-weight`} className="h-11 pe-8 text-end" inputMode="decimal" disabled={draft.noCooking || waiting > 0} aria-invalid={weightProblem !== undefined} value={draft.noCooking || waiting > 0 ? "" : draft.weight} onChange={(event) => { const weight = event.target.value; change((current) => ({ ...current, weight })); }} />
              <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true">{"g"}</span>
            </div>
            <span className="max-w-64 text-muted-foreground">{t(waiting > 0 ? "weight_unconverted" : imported !== undefined && imported.recipe.finished_weight_g === null && draft.weight === "" && !draft.noCooking ? "ai_weight_hint" : "weight_hint")}</span>
            {weightProblem === undefined ? null : <FieldError text={sayProblem(t, weightProblem.code)} />}
            <label className="flex min-h-11 items-center gap-2 font-medium md:min-h-8">
              <input type="checkbox" className="size-5" checked={draft.noCooking} onChange={(event) => { const noCooking = event.target.checked; change((current) => ({ ...current, noCooking })); }} />
              {t("no_cooking")}
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="font-semibold">
                {t("steps_and_ingredients")}
                <Required />
              </h2>
              <p className="text-sm text-muted-foreground">{t("steps_hint")}</p>
              {waiting === 0 ? null : <p role="status" className="text-sm font-medium">{t("unfinished_count", { count: waiting })}</p>}
            </div>
            {pasted ? (
              <Button type="button" variant="outline" className="h-11 px-4 md:h-9" onClick={() => { setShowOriginals((shown) => !shown); }}>
                {t(showOriginals ? "hide_originals" : "show_originals")}
              </Button>
            ) : null}
          </div>
          {draft.steps.map((step, index) => <StepCard key={step.id} {...shared} step={step} index={index} added={added} onAdd={setAdded} />)}
          <div>
            <Button type="button" variant="outline" className="h-11 px-4" disabled={draft.steps.length >= MAX_STEPS} onClick={() => { const next = addStep(draft); change(() => next); setAdded(next.steps.at(-1)?.lines[0]?.id ?? null); }}>
              <Plus className="size-4" aria-hidden="true" />
              {t("add_step")}
            </Button>
          </div>
        </div>

        {original === null ? null : (
          <DeleteControl
            t={t}
            label={t("delete_recipe")}
            name={original.recipe.name}
            body={t("delete_body")}
            warning={usedBy.length === 0 ? undefined : t("delete_used_by", { count: usedBy.length, names: new Intl.ListFormat(locale).format(usedBy) })}
            asking={confirmingDelete}
            onAsk={setConfirmingDelete}
            deleting={remove.isPending}
            disabled={recipes.data === undefined}
            onDelete={() => { remove.mutate(); }}
          />
        )}
      </section>

      <SaveBar t={t} back={back} problems={shown.length} saving={save.isPending} saved={save.isSuccess} {...(imported === undefined ? {} : { note: t("ai_not_saved") })} />
    </form>
  );
}

/** A problem in words, without saying where it is. */
function sayProblem(t: RecipesMessages, code: ProblemCode): string {
  switch (code) {
    case "name_required":
      return t("error_name_required");
    case "name_too_long":
      return t("error_name_too_long", { max: MAX_NAME });
    case "type_required":
      return t("error_type_required");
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
    case "timer_name_and_time":
      return t("error_timer_name_and_time");
    case "timer_name_required":
      return t("error_timer_name_required");
    case "timer_name_too_long":
      return t("error_timer_name_too_long", { max: MAX_TIMER_NAME });
    case "timer_time_invalid":
      return t("error_timer_time_invalid");
    case "timer_time_too_long":
      return t("error_timer_time_too_long");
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

function StepCard(props: Shared & { step: Step; index: number; added: RecipeIngredientId | null; onAdd: (id: RecipeIngredientId | null) => void }) {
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
            <Button type="button" variant="ghost" className="h-11 px-3" aria-label={t("add_ingredient_to", { number })} disabled={lineCount >= MAX_INGREDIENTS} onClick={() => { const next = addLine(props.draft, step.id); change(() => next); props.onAdd(next.steps.find((other) => other.id === step.id)?.lines.at(-1)?.id ?? null); }}>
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
          {!props.showOriginals || step.original === null || step.original === step.text ? null : <p className="text-sm text-muted-foreground break-words whitespace-pre-line" dir="auto">{t("original_line", { text: step.original })}</p>}
          <TimerFields
            t={t}
            step={number}
            timers={step.timers}
            problemOf={(key) => {
              const found = props.problems.find((other) => other.at === "timer" && other.stepId === step.id && other.key === key);
              return found === undefined ? null : sayProblem(t, found.code);
            }}
            onChange={(timers) => { change((current) => setStepTimers(current, step.id, timers)); }}
          />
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
  // K7: a line whose food is measured in the other unit than AI worked in has no amount yet.
  const waits = (props.unconverted && isUnfinished(line)) || (props.fromAi && line.original !== null && line.food !== null && line.amount.trim() === "");
  // E9a: the foods the pasted line may mean come first while it has none.
  const { original } = line;
  const meant = (choice: FoodChoice) => (original !== null && mayMean(original, views.get(choice.food.id)?.food.name ?? choice.label) ? 0 : 1);
  const choices = original === null || line.food !== null ? props.choices : props.choices.toSorted((a, b) => meant(a) - meant(b));
  const choose = (food: LineFood | null) => {
    set(chooseFood(line, food, food === null ? undefined : food.kind === "new" ? food.measure : views.get(food.id)?.food.measure, props.locale));
  };
  return (
    <li data-drag-row className={`flex flex-col gap-2 p-3 ${waits ? "bg-amber-50 dark:bg-amber-950/30" : ""}`} {...dropZone(props.dragged, "line", (item) => { if (item.kind === "line") { change((current) => moveLine(current, item.id, step.id, at)); } })}>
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
            choices={choices}
            loading={props.foodsLoading}
            failed={props.foodsFailed}
            onChoose={choose}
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
      {!props.showOriginals || original === null ? null : <p className="text-sm text-muted-foreground break-words" dir="auto">{t("original_line", { text: original })}</p>}
      {props.fromAi && isNew && line.original !== null ? <p className="rounded-md bg-amber-50 p-2 text-sm dark:bg-amber-950/30">{t("ai_new_category", { name })}</p> : null}
      {waits ? <p className="text-sm font-medium">{t(line.food === null ? "needs_food_and_amount" : "needs_amount")}</p> : null}
      {problems.map((problem) => <FieldError key={problem.code} text={sayProblem(t, problem.code)} />)}
      {refused === null ? null : <FieldError text={refused} />}
    </li>
  );
}
