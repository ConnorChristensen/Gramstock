"use client";
// The template editor (E12): a name and parts, each with the foods it may use, how many go in one bowl, the amount one person's
// bowl starts with, whether it is optional and what to do with it. A template is saved whole under one version.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Minus, Plus, X } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { TemplateView } from "@gramstock/recipes-contract/inputs";
import { newId, RecipeTemplateId, type FoodId, type RecipeTemplatePartId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useRecipesApi } from "./api.tsx";
import { BackLink, BOX, DeleteControl, EditorSkeleton, FieldError, IconButton, Notice, PAGE, ProblemList, Required, SaveBar, StaleNotice, useOpenedWith } from "./editor-parts.tsx";
import { errorMessage, recipesErrorOf, type Names } from "./errors.ts";
import { FoodPicker, type FoodChoice } from "./food-picker.tsx";
import { isDish, useFoodName } from "./foods.ts";
import { unitSymbol } from "./format.ts";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import {
  addChoice,
  addPart,
  allTicked,
  draftOfTemplate,
  emptyTemplate,
  MAX_CHOICES,
  MAX_INSTRUCTIONS,
  MAX_NAME,
  MAX_PART_NAME,
  MAX_PARTS,
  movePart,
  newPart,
  readTemplate,
  removeChoice,
  removePart,
  setChoiceAmount,
  setPart,
  tickAll,
  toggleChoice,
  unitsOf,
  type Part,
  type PartKind,
  type TemplateDraft,
  type TemplateProblem,
} from "./template-model.ts";

export interface TemplateEditorProps {
  readonly locale: Locale;
  /** Left out for a new template. The ID is the route's text, so a wrong one is shown as not found. */
  readonly templateId?: string | undefined;
  readonly onSaved: (templateId: RecipeTemplateId) => void;
  readonly onDeleted: () => void;
}

export function TemplateEditor(props: TemplateEditorProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  // "Reload" starts the editor afresh from what is stored now.
  const [generation, setGeneration] = useState(0);
  const reload = () => { setGeneration((value) => value + 1); };
  if (props.templateId === undefined) {
    return <Editor key={generation} {...props} t={t} original={null} latest={null} onReload={reload} />;
  }
  const id = RecipeTemplateId.safeParse(props.templateId);
  return id.success ? <Loader key={generation} {...props} t={t} id={id.data} onReload={reload} /> : <Notice t={t} text={t("template_missing")} />;
}

function Loader(props: TemplateEditorProps & { t: RecipesMessages; id: RecipeTemplateId; onReload: () => void }) {
  const { t } = props;
  const api = useRecipesApi();
  const template = useQuery(api.recipes.getTemplate.queryOptions({ input: { id: props.id } }));
  const original = useOpenedWith<TemplateView>(template.data, template.isFetching);
  if (original === null) {
    if (template.isError && template.data === undefined) {
      return recipesErrorOf(template.error)?.code === "template_not_found" ? (
        <Notice t={t} text={t("template_missing")} />
      ) : (
        <Notice t={t} text={t("template_failed")} retry={() => { void template.refetch(); }} />
      );
    }
    return <EditorSkeleton t={t} />;
  }
  if (original.template.archived_at !== null) {
    return <Notice t={t} text={t("template_deleted")} />;
  }
  return <Editor {...props} original={original} latest={template.data ?? original} />;
}

/** What a part needs to show and change itself. */
interface Shared {
  readonly t: RecipesMessages;
  readonly locale: Locale;
  readonly draft: TemplateDraft;
  readonly change: (next: (draft: TemplateDraft) => TemplateDraft) => void;
  readonly views: ReadonlyMap<FoodId, FoodViewWire>;
  readonly labelOf: (view: FoodViewWire) => string;
  /** Every food in the food list, as a picker offers it. */
  readonly choices: readonly FoodChoice[];
  readonly foodsLoading: boolean;
  readonly foodsFailed: boolean;
}

/** A food's name, or an ellipsis while it is being read. */
function foodName(shared: Pick<Shared, "views" | "labelOf">, id: FoodId): string {
  const view = shared.views.get(id);
  return view === undefined ? "…" : shared.labelOf(view);
}

/** What a part is called: its own name, or what its category or food is called now. */
function partName(shared: Pick<Shared, "t" | "views" | "labelOf">, part: Part, number: number): string {
  const unnamed = shared.t("part_unnamed", { number });
  if (part.kind === "several_foods") {
    return part.name.trim() === "" ? unnamed : part.name.trim();
  }
  const food = part.kind === "category" ? part.categoryId : (part.choices[0]?.foodId ?? null);
  return food === null ? unnamed : foodName(shared, food);
}

/** The units of what a part allows. A category with nothing allowed yet goes by its own. */
function partUnits(views: ReadonlyMap<FoodId, FoodViewWire>, part: Part): "g" | "ml" | "mixed" {
  const allowed = part.choices.flatMap((choice) => views.get(choice.foodId)?.food.measure ?? []);
  const own = part.categoryId === null ? undefined : views.get(part.categoryId)?.food.measure;
  return unitsOf(allowed.length === 0 && own !== undefined ? [own] : allowed);
}

const AMOUNT_LABELS = { g: "amount_grams", ml: "amount_millilitres", mixed: "amount_either" } as const;
const AMOUNT_ERRORS = { g: "error_grams", ml: "error_millilitres", mixed: "error_either" } as const;
const KINDS = { category: "part_category", one_food: "part_one_food", several_foods: "part_several_foods" } as const;

/** A problem in words, without saying which part it is in. */
function sayProblem(shared: Pick<Shared, "t" | "views" | "labelOf">, part: Part | undefined, problem: TemplateProblem): string {
  const { t, views } = shared;
  switch (problem.code) {
    case "name_required":
      return t("error_name_required");
    case "name_too_long":
      return t("error_name_too_long", { max: MAX_NAME });
    case "no_parts":
      return t("error_no_parts");
    case "category_required":
      return t("error_category_required");
    case "category_archived":
      return t("error_category_deleted", { name: part?.categoryId == null ? "…" : foodName(shared, part.categoryId) });
    case "food_required":
      return t("error_food_required");
    case "food_archived":
      return t(part?.kind === "one_food" ? "error_one_food_deleted" : "error_choice_deleted", { name: foodName(shared, problem.foodId) });
    case "part_name_required":
      return t("error_part_name_required");
    case "part_name_too_long":
      return t("error_part_name_too_long", { max: MAX_PART_NAME });
    case "too_few_choices":
      return t("error_too_few", { count: problem.pickCount });
    case "too_many_choices":
      return t("error_too_many_choices", { max: MAX_CHOICES });
    case "amount_invalid":
      return t(AMOUNT_ERRORS[part === undefined ? "g" : partUnits(views, part)]);
    case "choice_amount_invalid":
      return t(views.get(problem.foodId)?.food.measure === "ml" ? "error_millilitres_of" : "error_grams_of", { name: foodName(shared, problem.foodId) });
    case "instructions_too_long":
      return t("error_instructions_too_long", { max: MAX_INSTRUCTIONS });
  }
}

function Editor(props: TemplateEditorProps & { t: RecipesMessages; original: TemplateView | null; latest: TemplateView | null; onReload: () => void }) {
  const { t, locale, original } = props;
  const api = useRecipesApi();
  const queryClient = useQueryClient();
  const labelOf = useFoodName(locale);
  const id = useId();
  const [draft, setDraft] = useState<TemplateDraft>(() => (original === null ? emptyTemplate() : draftOfTemplate(original)));
  // The ID is chosen once, so saving twice never makes two templates (ERD rule 6.8).
  const [templateId] = useState<RecipeTemplateId>(() => original?.template.id ?? newId(RecipeTemplateId));
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // The part just added, whose first box takes the focus. Any other change forgets it.
  const [added, setAdded] = useState<RecipeTemplatePartId | null>(null);
  const change = (next: (current: TemplateDraft) => TemplateDraft) => {
    setFailure(null);
    setAdded(null);
    setDraft(next);
  };

  const listed = useQuery(api.catalog.listFoods.queryOptions());
  // A food the list doesn't have was deleted: it is read by itself, to be named.
  const listedIds = new Set((listed.data ?? []).map((view) => view.food.id));
  const used = draft.parts.flatMap((part) => [...(part.categoryId === null ? [] : [part.categoryId]), ...part.choices.map((choice) => choice.foodId)]);
  const unlisted = listed.data === undefined ? [] : [...new Set(used.filter((food) => !listedIds.has(food)))].sort();
  const lookedUp = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: unlisted } }), enabled: unlisted.length > 0 });
  const views = new Map<FoodId, FoodViewWire>([...(listed.data ?? []), ...(lookedUp.data ?? [])].map((view) => [view.food.id, view]));
  const archived = new Set([...views.values()].filter((view) => view.food.archived_at !== null).map((view) => view.food.id));

  const byName = new Intl.Collator(locale);
  const choices = (listed.data ?? [])
    .map((view): FoodChoice => ({ food: { kind: "existing", id: view.food.id }, kind: isDish(view) ? "recipe" : view.kind, label: labelOf(view), name: view.food.name }))
    .sort((a, b) => byName.compare(a.label, b.label));

  const read = readTemplate(draft, archived);
  const problems = read.ok ? [] : read.problems;
  // Nothing is called wrong before Save is pressed, except what is wrong with what is already stored.
  const shown = submitted ? problems : problems.filter((problem) => problem.code === "food_archived" || problem.code === "category_archived");

  const shared: Shared = { t, locale, draft, change, views, labelOf, choices, foodsLoading: listed.data === undefined, foodsFailed: listed.isError };

  const save = useMutation({
    mutationFn: async () => {
      if (!read.ok) {
        return;
      }
      if (original === null) {
        await api.recipes.createTemplate.call({ id: templateId, ...read.value });
      } else {
        await api.recipes.updateTemplate.call({ id: templateId, expected_updated_at: original.template.updated_at, ...read.value });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      props.onSaved(templateId);
    },
    onError: async (error) => {
      setFailure(error);
      // A food may have been deleted, or the template changed: read again, so the parts and the notice say so.
      await queryClient.invalidateQueries();
    },
  });

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const remove = useMutation({
    mutationFn: async () => {
      await api.recipes.archiveTemplate.call({ id: templateId });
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

  // J8: someone else saved the template while this was open. Saving would be refused, so say so now. This editor's own save is not.
  const own = save.isPending || save.isSuccess || remove.isPending || remove.isSuccess;
  const stale = !own && original !== null && props.latest !== null && props.latest.template.updated_at !== original.template.updated_at;
  const names: Names = { recipe: () => "…", food: (food) => foodName(shared, food) };
  const problemText = (problem: TemplateProblem): string => {
    switch (problem.at) {
      case "name":
        return t("problem_in_name", { problem: sayProblem(shared, undefined, problem) });
      case "template":
        return sayProblem(shared, undefined, problem);
      case "part": {
        const part = draft.parts.find((other) => other.id === problem.partId);
        return part === undefined ? sayProblem(shared, part, problem) : t("problem_in_part", { part: partName(shared, part, problem.number), problem: sayProblem(shared, part, problem) });
      }
    }
  };
  const back = original === null ? "/recipes" : `/recipes/templates/${original.template.id}`;
  const nameProblem = shown.find((problem) => problem.at === "name");
  const add = (kind: PartKind) => {
    const part = newPart(kind);
    change((current) => addPart(current, part));
    setAdded(part.id);
  };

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
          <BackLink href={back}>{original === null ? t("title") : original.template.name}</BackLink>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold break-words">{original === null ? t("template_new_title") : t("title_edit", { name: original.template.name })}</h1>
            <Badge variant="outline">{t("template_badge")}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{t("template_intro")}</p>
        </div>
        {stale ? <StaleNotice t={t} onReload={props.onReload} /> : null}
        <ProblemList t={t} problems={shown.map(problemText)} />
        {failure === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(t, failure, names)}</AlertDescription>
          </Alert>
        )}

        <div className="flex max-w-xl flex-col gap-1.5 text-sm">
          <label htmlFor={`${id}-name`} className="font-medium">
            {t("name_label")}
            <Required />
          </label>
          <Input id={`${id}-name`} className="h-11" autoFocus={original === null} aria-required="true" aria-invalid={nameProblem !== undefined} value={draft.name} onChange={(event) => { const name = event.target.value; change((current) => ({ ...current, name })); }} />
          <span className="text-muted-foreground">{t("template_name_hint")}</span>
          {nameProblem === undefined ? null : <FieldError text={sayProblem(shared, undefined, nameProblem)} />}
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <h2 className="text-base font-semibold text-foreground">
              {t("parts")}
              <Required />
            </h2>
            <p>{t("parts_hint")}</p>
            <p>{t("parts_amount_hint")}</p>
            <p>{t("parts_optional_hint")}</p>
          </div>
          {draft.parts.map((part, index) => (
            <PartCard key={part.id} {...shared} part={part} index={index} isNew={part.id === added} problems={shown.filter((problem) => problem.at === "part" && problem.partId === part.id)} />
          ))}
          <div role="group" aria-label={t("add_part")} className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t("add_part")}</p>
            <div className="flex flex-wrap gap-2">
              {([["category", "add_from_category"], ["one_food", "add_one_food"], ["several_foods", "add_several_foods"]] as const).map(([kind, label]) => (
                <Button key={kind} type="button" variant="outline" className="h-11 px-4" disabled={draft.parts.length >= MAX_PARTS} onClick={() => { add(kind); }}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t(label)}
                </Button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{t("add_part_hint")}</p>
          </div>
        </div>

        {original === null ? null : (
          <DeleteControl
            t={t}
            label={t("delete_template")}
            name={original.template.name}
            body={t("delete_template_body")}
            asking={confirmingDelete}
            onAsk={setConfirmingDelete}
            deleting={remove.isPending}
            onDelete={() => { remove.mutate(); }}
          />
        )}
      </section>

      <SaveBar t={t} back={back} problems={shown.length} saving={save.isPending} saved={save.isSuccess} note={t("template_note")} />
    </form>
  );
}

function PartCard(props: Shared & { part: Part; index: number; isNew: boolean; problems: readonly TemplateProblem[] }) {
  const { t, part, index, change, draft, views } = props;
  const id = useId();
  const name = partName(props, part, index + 1);
  const units = partUnits(views, part);
  const bad = (...codes: TemplateProblem["code"][]) => props.problems.some((problem) => codes.includes(problem.code));
  const set = (patch: Parameters<typeof setPart>[2]) => { change((current) => setPart(current, part.id, patch)); };
  return (
    <div role="group" aria-label={name} className="rounded-xl border">
      <div className="flex items-center gap-1 rounded-t-xl border-b bg-muted/50 py-1 ps-4 pe-2">
        <h3 className="min-w-0 text-sm font-medium break-words">{name}</h3>
        <span className="me-auto ms-1 text-sm text-muted-foreground">{t(KINDS[part.kind])}</span>
        <IconButton label={t("part_up", { name })} disabled={index === 0} onClick={() => { change((current) => movePart(current, part.id, index - 1)); }}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("part_down", { name })} disabled={index === draft.parts.length - 1} onClick={() => { change((current) => movePart(current, part.id, index + 1)); }}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("part_remove", { name })} onClick={() => { change((current) => removePart(current, part.id)); }}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 p-4 lg:border-e">
          {part.kind === "several_foods" ? (
            <div className="flex max-w-sm flex-col gap-1.5 text-sm">
              <label htmlFor={`${id}-name`} className="font-medium">
                {t("part_name_label")}
                <Required />
              </label>
              <Input id={`${id}-name`} className="h-11 md:h-9" autoFocus={props.isNew} aria-required="true" aria-invalid={bad("part_name_required", "part_name_too_long")} value={part.name} onChange={(event) => { set({ name: event.target.value }); }} />
            </div>
          ) : null}
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            {part.kind === "one_food" ? null : <HowMany t={t} part={part} name={name} onChange={(pickCount) => { set({ pickCount }); }} />}
            {part.kind === "several_foods" ? null : (
              <div className="flex flex-col gap-1.5 text-sm">
                <label htmlFor={`${id}-amount`} className="font-medium">
                  {t(AMOUNT_LABELS[units])}
                  <Required />
                </label>
                <AmountBox id={`${id}-amount`} unit={units === "mixed" ? t("unit_either") : unitSymbol(units)} invalid={bad("amount_invalid")} value={part.amount} onChange={(amount) => { set({ amount }); }} />
              </div>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-5" checked={part.optional} onChange={(event) => { set({ optional: event.target.checked }); }} />
              {t("optional")}
            </label>
          </div>
          {props.problems.map((problem, at) => <FieldError key={at} text={sayProblem(props, part, problem)} />)}
          {part.kind === "category" ? <CategoryFoods {...props} name={name} /> : part.kind === "one_food" ? <OneFood {...props} /> : <SeveralFoods {...props} />}
        </div>
        <div className="flex flex-col p-4 max-lg:border-t">
          <textarea
            className={`${BOX} min-h-24 w-full flex-1 resize-y`}
            aria-label={t("instructions_label", { name })}
            aria-invalid={bad("instructions_too_long")}
            placeholder={t("instructions_placeholder")}
            value={part.instructions}
            onChange={(event) => { set({ instructions: event.target.value }); }}
          />
        </div>
      </div>
    </div>
  );
}

function HowMany(props: { t: RecipesMessages; part: Part; name: string; onChange: (count: number) => void }) {
  const { t, part, name } = props;
  return (
    <div role="group" aria-label={t("how_many_for", { name })} className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{t(part.optional ? "up_to" : "how_many")}</span>
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("one_less", { name })} disabled={part.pickCount <= 1} onClick={() => { props.onChange(part.pickCount - 1); }}>
          <Minus className="size-4" aria-hidden="true" />
        </Button>
        <span aria-live="polite" className="w-9 text-center text-base">{new Intl.NumberFormat().format(part.pickCount)}</span>
        <Button type="button" variant="outline" size="icon" className="size-11" aria-label={t("one_more", { name })} disabled={part.pickCount >= MAX_CHOICES} onClick={() => { props.onChange(part.pickCount + 1); }}>
          <Plus className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

function AmountBox(props: { id?: string; label?: string; unit: string; invalid: boolean; value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative w-32 shrink-0">
      <Input id={props.id} aria-label={props.label} className="h-11 pe-16 text-end" inputMode="numeric" aria-required="true" aria-invalid={props.invalid} value={props.value} onChange={(event) => { props.onChange(event.target.value); }} />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden="true">{props.unit}</span>
    </div>
  );
}

function AllowedHeading(props: { t: RecipesMessages; count: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">
        <span className="font-medium">{props.t("allowed")}</span> <span className="text-muted-foreground">{props.count}</span>
      </p>
      {props.children}
    </div>
  );
}

/** A food on a row of its own, which can be taken out of the part. */
function FoodRow(props: { t: RecipesMessages; badge?: string; name: string; onRemove: () => void; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {props.badge === undefined ? null : <Badge variant="outline">{props.badge}</Badge>}
      <span className="me-auto min-w-0 break-words">{props.name}</span>
      {props.children}
      <IconButton label={props.t("part_remove", { name: props.name })} onClick={props.onRemove}>
        <X className="size-4" aria-hidden="true" />
      </IconButton>
    </li>
  );
}

const badgeOf = (view: FoodViewWire | undefined): "kind_product" | "kind_category" | "kind_recipe" => (view === undefined ? "kind_product" : isDish(view) ? "kind_recipe" : view.kind === "category" ? "kind_category" : "kind_product");

/** A category's part: the foods directly inside it to tick, and whatever else was added. */
function CategoryFoods(props: Shared & { part: Part; name: string; isNew: boolean }) {
  const { t, part, change, views, choices, locale } = props;
  const api = useRecipesApi();
  const [adding, setAdding] = useState(false);
  const chosen = part.categoryId;
  const members = useQuery({ ...api.catalog.browse.queryOptions({ input: { category_id: chosen } }), enabled: chosen !== null && views.get(chosen)?.food.archived_at == null });

  if (chosen === null) {
    return (
      <FoodPicker
        t={t}
        chosen=""
        isNew={false}
        autoFocus={props.isNew}
        invalid={false}
        label={t("category_label")}
        placeholder={t("category_placeholder")}
        none={t("picker_add_under_foods")}
        choices={choices.filter((choice) => choice.kind === "category")}
        loading={props.foodsLoading}
        failed={props.foodsFailed}
        onChoose={(food) => { if (food !== null) { change((current) => setPart(current, part.id, { categoryId: food.id })); } }}
      />
    );
  }
  // A deleted category has nothing to offer: the part says so, and can only be removed.
  if (views.get(chosen)?.food.archived_at != null) {
    return null;
  }
  if (members.isError) {
    return <p className="text-sm text-destructive">{t("members_failed")}</p>;
  }
  if (members.data === undefined) {
    return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  }

  const byName = new Intl.Collator(locale);
  const listed = members.data.map((view) => ({ id: view.food.id, label: props.labelOf(view) })).sort((a, b) => byName.compare(a.label, b.label));
  const memberIds = listed.map((member) => member.id);
  const ticked = new Set(part.choices.map((choice) => choice.foodId));
  const others = part.choices
    .filter((choice) => !memberIds.includes(choice.foodId))
    .map((choice) => ({ id: choice.foodId, label: foodName(props, choice.foodId), badge: badgeOf(views.get(choice.foodId)) }))
    .sort((a, b) => byName.compare(a.label, b.label));

  const of = t("allowed_of", { ticked: memberIds.filter((member) => ticked.has(member)).length, total: memberIds.length });
  const counted = (badge: ReturnType<typeof badgeOf>) => others.filter((other) => other.badge === badge).length;
  const extras = ([["kind_recipe", "allowed_recipes"], ["kind_product", "allowed_products"], ["kind_category", "allowed_categories"]] as const).flatMap(([badge, message]) => (counted(badge) === 0 ? [] : [t(message, { count: counted(badge) })]));
  const count = extras.length === 0 ? of : t("allowed_plus", { count: of, extras: new Intl.ListFormat(locale).format(extras) });

  return (
    <div className="flex flex-col gap-2">
      <AllowedHeading t={t} count={count}>
        {listed.length === 0 ? null : (
          <Button type="button" variant="ghost" className="h-11 px-3 md:h-9" onClick={() => { change((current) => tickAll(current, part.id, memberIds)); }}>
            {t(allTicked(part, memberIds) ? "untick_all" : "tick_all")}
          </Button>
        )}
      </AllowedHeading>
      {listed.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("category_empty")}</p>
      ) : (
        <ul className="grid gap-x-4 sm:grid-cols-2">
          {listed.map((member) => (
            <li key={member.id}>
              <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-9">
                <input type="checkbox" className="size-5 shrink-0" checked={ticked.has(member.id)} onChange={() => { change((current) => toggleChoice(current, part.id, member.id)); }} />
                <span className="min-w-0 break-words">{member.label}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {others.length === 0 ? null : (
        <ul aria-label={t("added_to", { name: props.name })} className="flex flex-col">
          {others.map((other) => <FoodRow key={other.id} t={t} badge={t(other.badge)} name={other.label} onRemove={() => { change((current) => removeChoice(current, part.id, other.id)); }} />)}
        </ul>
      )}
      {adding ? (
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <FoodPicker
              t={t}
              chosen=""
              isNew={false}
              autoFocus
              invalid={false}
              none={t("picker_add_under_foods")}
              choices={choices.filter((choice) => choice.food.id !== chosen && !ticked.has(choice.food.id) && !memberIds.includes(choice.food.id))}
              loading={props.foodsLoading}
              failed={props.foodsFailed}
              onChoose={(food) => { if (food !== null) { change((current) => addChoice(current, part.id, food.id)); setAdding(false); } }}
            />
          </div>
          <Button type="button" variant="ghost" className="h-11 px-3 md:h-9" onClick={() => { setAdding(false); }}>{t("cancel")}</Button>
        </div>
      ) : (
        <div>
          <Button type="button" variant="ghost" className="h-11 px-3" aria-label={t("add_to_named_part", { name: props.name })} disabled={part.choices.length >= MAX_CHOICES} onClick={() => { setAdding(true); }}>
            <Plus className="size-4" aria-hidden="true" />
            {t("add_to_part")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** A part of one food: the food is chosen once, and then there's nothing to choose. */
function OneFood(props: Shared & { part: Part; isNew: boolean }) {
  const { t, part, change } = props;
  if (part.choices.length > 0) {
    return <p className="text-sm text-muted-foreground">{t("one_food_hint")}</p>;
  }
  return (
    <FoodPicker
      t={t}
      chosen=""
      isNew={false}
      autoFocus={props.isNew}
      invalid={false}
      none={t("picker_add_under_foods")}
      choices={props.choices}
      loading={props.foodsLoading}
      failed={props.foodsFailed}
      onChoose={(food) => { if (food !== null) { change((current) => addChoice(current, part.id, food.id)); } }}
    />
  );
}

/** A part of several foods: each searched for, with an amount of its own. */
function SeveralFoods(props: Shared & { part: Part; problems: readonly TemplateProblem[] }) {
  const { t, part, change, views, choices, locale } = props;
  const chosen = new Set(part.choices.map((choice) => choice.foodId));
  const byName = new Intl.Collator(locale);
  const rows = part.choices.map((choice) => ({ ...choice, label: foodName(props, choice.foodId) })).sort((a, b) => byName.compare(a.label, b.label));
  return (
    <div className="flex flex-col gap-2">
      <AllowedHeading t={t} count={new Intl.NumberFormat(locale).format(part.choices.length)}>
        <span className="text-sm font-medium">
          {t(AMOUNT_LABELS[partUnits(views, part)])}
          <Required />
        </span>
      </AllowedHeading>
      {part.choices.length >= MAX_CHOICES ? null : (
        <FoodPicker
          t={t}
          chosen=""
          isNew={false}
          autoFocus={false}
          invalid={false}
          label={t("search_any")}
          placeholder={t("search_any_placeholder")}
          none={t("picker_add_under_foods")}
          choices={choices.filter((choice) => !chosen.has(choice.food.id))}
          loading={props.foodsLoading}
          failed={props.foodsFailed}
          onChoose={(food) => { if (food !== null) { change((current) => addChoice(current, part.id, food.id)); } }}
        />
      )}
      <ul className="flex flex-col gap-1">
        {rows.map((row) => {
          const measure = views.get(row.foodId)?.food.measure ?? "g";
          return (
            <FoodRow key={row.foodId} t={t} name={row.label} onRemove={() => { change((current) => removeChoice(current, part.id, row.foodId)); }}>
              <AmountBox
                label={t(measure === "ml" ? "millilitres_of" : "grams_of", { name: row.label })}
                unit={unitSymbol(measure)}
                invalid={props.problems.some((problem) => problem.code === "choice_amount_invalid" && problem.foodId === row.foodId)}
                value={row.amount}
                onChange={(amount) => { change((current) => setChoiceAmount(current, part.id, row.foodId, amount)); }}
              />
            </FoodRow>
          );
        })}
      </ul>
    </div>
  );
}
