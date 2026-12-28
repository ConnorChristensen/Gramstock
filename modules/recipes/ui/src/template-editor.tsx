"use client";
// The template editor (E12): a name and groups (a template's parts), each with a name, the fewest and most of its foods in
// one bowl, the categories, products and recipes it picks from with their amounts, and what to do with it. What is still to
// be put right shows as it is typed, and Save stays off until there is nothing. A template is saved whole under one version.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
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
import { isDish, useFoodName } from "./foods.ts";
import { GroupRow } from "./group-row.tsx";
import { GroupSearch } from "./group-search.tsx";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import { PartCounts } from "./part-counts.tsx";
import {
  addPart,
  addRow,
  allowedIn,
  draftOfTemplate,
  MAX_CHOICES,
  MAX_INSTRUCTIONS,
  MAX_NAME,
  MAX_PART_NAME,
  MAX_PARTS,
  movePart,
  newPart,
  newTemplate,
  pantryOf,
  readTemplate,
  removePart,
  removeRow,
  rowUnits,
  search,
  setPart,
  setRowAmount,
  setTicks,
  unitsOf,
  type Hit,
  type Pantry,
  type Part,
  type TemplateDraft,
  type TemplateProblem,
} from "./template-model.ts";
import { TypeField } from "./type-field.tsx";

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
    return <Loader key={generation} {...props} t={t} id={null} onReload={reload} />;
  }
  const id = RecipeTemplateId.safeParse(props.templateId);
  return id.success ? <Loader key={generation} {...props} t={t} id={id.data} onReload={reload} /> : <Notice t={t} text={t("template_missing")} />;
}

/** Reads the template and the foods it can be made of: the food list, what is inside what, and any deleted food it names. */
function Loader(props: TemplateEditorProps & { t: RecipesMessages; id: RecipeTemplateId | null; onReload: () => void }) {
  const { t, locale, id } = props;
  const api = useRecipesApi();
  const labelOf = useFoodName(locale);
  // A new template has nothing to read: its query is off, under an ID that stays the same.
  const [none] = useState(() => newId(RecipeTemplateId));
  const template = useQuery({ ...api.recipes.getTemplate.queryOptions({ input: { id: id ?? none } }), enabled: id !== null });
  const original = useOpenedWith<TemplateView>(template.data, template.isFetching);
  const listed = useQuery(api.catalog.listFoods.queryOptions());
  const memberships = useQuery(api.catalog.listMemberships.queryOptions());
  const listedIds = new Set((listed.data ?? []).map((view) => view.food.id));
  const used = (original?.parts ?? []).flatMap((part) => part.rows.flatMap((row) => [row.food_id, ...row.ticked]));
  // A food the list doesn't have was deleted: it is read by itself, to be named.
  const unlisted = listed.data === undefined ? [] : [...new Set(used.filter((food) => !listedIds.has(food)))].sort();
  const lookedUp = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: unlisted } }), enabled: unlisted.length > 0 });

  if (id !== null && original === null) {
    if (template.isError && template.data === undefined) {
      return recipesErrorOf(template.error)?.code === "template_not_found" ? (
        <Notice t={t} text={t("template_missing")} />
      ) : (
        <Notice t={t} text={t("template_failed")} retry={() => { void template.refetch(); }} />
      );
    }
    return <EditorSkeleton t={t} />;
  }
  if (original !== null && original.template.archived_at !== null) {
    return <Notice t={t} text={t("template_deleted")} />;
  }
  const failed = [listed, memberships, lookedUp].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    return <Notice t={t} text={t("template_failed")} retry={() => { void failed.refetch(); }} />;
  }
  if (listed.data === undefined || memberships.data === undefined || (unlisted.length > 0 && lookedUp.data === undefined)) {
    return <EditorSkeleton t={t} />;
  }
  const views: readonly FoodViewWire[] = [...listed.data, ...(lookedUp.data ?? [])];
  const pantry = pantryOf(
    views.map((view) => ({ id: view.food.id, kind: isDish(view) ? "recipe" : view.kind, name: view.food.name, label: labelOf(view), measure: view.food.measure, archived: view.food.archived_at !== null })),
    memberships.data,
    locale,
  );
  return <Editor {...props} pantry={pantry} original={original} latest={template.data ?? original} />;
}

/** What a group needs to show and change itself. */
interface Shared {
  readonly t: RecipesMessages;
  readonly locale: Locale;
  readonly pantry: Pantry;
  readonly draft: TemplateDraft;
  readonly change: (next: (draft: TemplateDraft) => TemplateDraft) => void;
}

const RANGE_PROBLEMS: readonly TemplateProblem["code"][] = ["min_invalid", "max_invalid", "min_above_max", "too_few_choices"];

/** Problems whose words start with a food's name, which keep their capital after the group's name. */
const NAMED_FIRST: readonly TemplateProblem["code"][] = ["food_archived", "food_moved", "food_twice"];

/** A problem in words, without saying which group it is in. */
function sayProblem(t: RecipesMessages, pantry: Pantry, part: Part | undefined, problem: TemplateProblem): string {
  const name = (id: FoodId) => pantry.foods.get(id)?.label ?? "…";
  switch (problem.code) {
    case "name_required":
      return t("error_name_required");
    case "name_too_long":
      return t("error_name_too_long", { max: MAX_NAME });
    case "type_required":
      return t("error_type_required");
    case "no_parts":
      return t("error_no_parts");
    case "no_rows":
      return t("error_no_rows");
    case "part_name_required":
      return t("error_part_name_required");
    case "part_name_too_long":
      return t("error_part_name_too_long", { max: MAX_PART_NAME });
    case "nothing_ticked":
      return t("error_nothing_ticked", { name: name(problem.foodId) });
    case "food_archived":
      return t("error_choice_deleted", { name: name(problem.foodId) });
    case "food_moved":
      return t("error_moved", { name: name(problem.foodId), category: name(problem.categoryId) });
    case "food_twice":
      return t("error_twice", { name: name(problem.foodId) });
    case "amount_invalid": {
      const row = part?.rows.find((other) => other.foodId === problem.foodId);
      return t("error_grams_of", { name: name(row?.foodId ?? problem.foodId) });
    }
    case "too_few_choices":
      return t("counts_min_above_foods", { foods: problem.count, min: problem.min });
    case "min_invalid":
      return t("error_min_invalid");
    case "max_invalid":
      return t("error_max_invalid");
    case "min_above_max":
      return t("error_min_above_max");
    case "too_many_choices":
      return t("error_too_many_choices", { max: MAX_CHOICES });
    case "instructions_too_long":
      return t("error_instructions_too_long", { max: MAX_INSTRUCTIONS });
  }
}

function Editor(props: TemplateEditorProps & { t: RecipesMessages; pantry: Pantry; original: TemplateView | null; latest: TemplateView | null; onReload: () => void }) {
  const { t, locale, pantry, original } = props;
  const api = useRecipesApi();
  const queryClient = useQueryClient();
  const id = useId();
  const [draft, setDraft] = useState<TemplateDraft>(() => (original === null ? newTemplate() : draftOfTemplate(original, pantry)));
  // The ID is chosen once, so saving twice never makes two templates (ERD rule 6.8).
  const [templateId] = useState<RecipeTemplateId>(() => original?.template.id ?? newId(RecipeTemplateId));
  const [failure, setFailure] = useState<unknown>(null);
  // The group just added, whose name takes the focus. Any other change forgets it.
  const [added, setAdded] = useState<RecipeTemplatePartId | null>(null);
  const change = (next: (current: TemplateDraft) => TemplateDraft) => {
    setFailure(null);
    setAdded(null);
    setDraft(next);
  };

  const { value, problems, waiting } = readTemplate(draft, pantry);
  const shared: Shared = { t, locale, pantry, draft, change };

  const save = useMutation({
    mutationFn: async () => {
      if (value === null) {
        return;
      }
      if (original === null) {
        await api.recipes.createTemplate.call({ id: templateId, ...value });
      } else {
        await api.recipes.updateTemplate.call({ id: templateId, expected_updated_at: original.template.updated_at, ...value });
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
  const names: Names = { recipe: () => "…", food: (food) => pantry.foods.get(food)?.label ?? "…" };
  const problemText = (problem: TemplateProblem): string => {
    switch (problem.at) {
      case "name":
        return t("problem_in_name", { problem: sayProblem(t, pantry, undefined, problem) });
      case "type":
        return t("problem_in_type", { problem: sayProblem(t, pantry, undefined, problem) });
      case "template":
        return sayProblem(t, pantry, undefined, problem);
      case "part": {
        const part = draft.parts.find((other) => other.id === problem.partId);
        const name = part?.name.trim() ?? "";
        const text = sayProblem(t, pantry, part, problem);
        const rest = NAMED_FIRST.includes(problem.code) ? text : text.charAt(0).toLocaleLowerCase(locale) + text.slice(1);
        return t("problem_in_part", { part: name === "" ? t("new_group_title") : name, problem: rest });
      }
    }
  };
  const back = original === null ? "/recipes" : `/recipes/templates/${original.template.id}`;
  const nameProblem = problems.find((problem) => problem.at === "name");
  const typeProblem = problems.find((problem) => problem.at === "type");
  const add = () => {
    const part = newPart();
    change((current) => addPart(current, part));
    setAdded(part.id);
  };
  const note = waiting ? t("bar_new_group") : original === null ? t("bar_new") : t("template_note");

  return (
    <form
      noValidate
      className="flex min-h-full flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        setFailure(null);
        if (value !== null && !save.isPending && !save.isSuccess) {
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
        <ProblemList t={t} problems={problems.map(problemText)} />
        {failure === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(t, failure, names)}</AlertDescription>
          </Alert>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,36rem)_auto] lg:justify-start">
        <div className="flex flex-col gap-1.5 text-sm">
          <label htmlFor={`${id}-name`} className="font-medium">
            {t("name_label")}
            <Required />
          </label>
          <Input id={`${id}-name`} className="h-11" autoFocus={original === null} aria-required="true" aria-invalid={nameProblem !== undefined} value={draft.name} onChange={(event) => { const name = event.target.value; change((current) => ({ ...current, name })); }} />
          <span className="text-muted-foreground">{t("template_name_hint")}</span>
          {nameProblem === undefined ? null : <FieldError text={sayProblem(t, pantry, undefined, nameProblem)} />}
        </div>
        <TypeField t={t} value={draft.type} problem={typeProblem === undefined ? undefined : sayProblem(t, pantry, undefined, typeProblem)} onChange={(type) => { change((current) => ({ ...current, type })); }} />
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 text-sm text-muted-foreground">
            <h2 className="text-base font-semibold text-foreground">
              {t("parts")}
              <Required />
            </h2>
            <p>{t("parts_hint")}</p>
            <p>{t("parts_counts_hint")}</p>
            <p>{t("parts_amount_hint")}</p>
          </div>
          {draft.parts.map((part, index) => (
            <GroupCard key={part.id} {...shared} part={part} index={index} isNew={part.id === added} problem={problems.find((problem) => problem.at === "part" && problem.partId === part.id)} />
          ))}
          <div>
            <Button type="button" variant="outline" className="h-11 px-4" disabled={draft.parts.length >= MAX_PARTS} onClick={add}>
              <Plus className="size-4" aria-hidden="true" />
              {t("add_group")}
            </Button>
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

      <SaveBar t={t} back={back} problems={problems.length} blocked={value === null} saving={save.isPending} saved={save.isSuccess} note={note} />
    </form>
  );
}

function GroupCard(props: Shared & { part: Part; index: number; isNew: boolean; problem: TemplateProblem | undefined }) {
  const { t, locale, pantry, part, index, change, draft, problem } = props;
  const id = part.id;
  const who = part.name.trim() === "" ? t("new_group") : part.name.trim();
  // The row just added: its amount takes the focus.
  const [addedRow, setAddedRow] = useState<FoodId | null>(null);
  // The categories showing their ticks: one just added, or ticked from the search, opens by itself.
  const [open, setOpen] = useState<ReadonlySet<FoodId>>(new Set());
  const show = (row: FoodId, shown: boolean) => {
    setOpen((current) => new Set(shown ? [...current, row] : [...current].filter((other) => other !== row)));
  };
  const units = unitsOf(part.rows.flatMap((row) => {
    const own = rowUnits(pantry, row);
    return own === "mixed" ? ["g", "ml"] as const : [own];
  }));
  const set = (patch: Parameters<typeof setPart>[2]) => { change((current) => setPart(current, id, patch)); };
  // What the minimum and maximum say for themselves isn't said twice.
  const error = problem === undefined || RANGE_PROBLEMS.includes(problem.code) ? undefined : sayProblem(t, pantry, part, problem);
  const nameOfRow = ({ action }: Hit) => ("row" in action ? (pantry.foods.get(action.row)?.label ?? "…") : "");
  const pick = (hit: Hit) => {
    const { action } = hit;
    if (action.kind === "add") {
      change((current) => addRow(current, id, pantry, hit.food.id));
      setAddedRow(hit.food.id);
      show(hit.food.id, true);
    } else if (action.kind === "tick") {
      change((current) => setTicks(current, id, action.row, action.foods, true));
      show(action.row, true);
    }
  };
  return (
    <div role="group" aria-label={who} className="rounded-xl border">
      <div className="flex items-center gap-1 rounded-t-xl border-b bg-muted/50 py-2 ps-3 pe-2">
        <div className="me-auto min-w-0 flex-1">
          <Input
            className="h-11 max-w-xs bg-background font-medium md:h-9"
            autoFocus={props.isNew}
            aria-label={part.name.trim() === "" ? t("name_of_group") : t("name_of", { name: part.name.trim() })}
            aria-required="true"
            aria-invalid={!part.fresh && part.name.trim() === ""}
            placeholder={t("group_name_placeholder")}
            value={part.name}
            onChange={(event) => { set({ name: event.target.value }); }}
          />
        </div>
        <IconButton label={t("part_up", { name: who })} disabled={index === 0} onClick={() => { change((current) => movePart(current, id, index - 1)); }}>
          <ArrowUp className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("part_down", { name: who })} disabled={index === draft.parts.length - 1} onClick={() => { change((current) => movePart(current, id, index + 1)); }}>
          <ArrowDown className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t("part_remove", { name: who })} onClick={() => { change((current) => removePart(current, id)); }}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 p-4 text-sm lg:border-e">
          <PartCounts t={t} name={who} min={part.min} max={part.max} foods={allowedIn(pantry, part).length} onChange={set} />
          {part.rows.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 font-medium">
                <span>{t("pick_from")}</span>
                <span className="pe-10">
                  {t(units === "g" ? "amount_grams" : "amount_either")}
                  <Required />
                </span>
              </div>
              <ul className="flex flex-col gap-2">
                {part.rows.map((row) => (
                  <GroupRow
                    key={row.foodId}
                    t={t}
                    locale={locale}
                    pantry={pantry}
                    row={row}
                    who={who}
                    open={open.has(row.foodId)}
                    onOpen={(shown) => { show(row.foodId, shown); }}
                    focus={row.foodId === addedRow}
                    invalid={problem?.code === "amount_invalid" && "foodId" in problem && problem.foodId === row.foodId}
                    onAmount={(amount) => { change((current) => setRowAmount(current, id, row.foodId, amount)); }}
                    onTick={(foods, on) => { change((current) => setTicks(current, id, row.foodId, foods, on)); }}
                    onRemove={() => { change((current) => removeRow(current, id, row.foodId)); }}
                  />
                ))}
              </ul>
            </div>
          )}
          {error === undefined ? null : <FieldError text={error} />}
          <GroupSearch t={t} label={t("add_to_named_group", { who })} find={(text) => search(pantry, part, text, locale)} nameOf={nameOfRow} onPick={pick} />
        </div>
        <div className="flex flex-col p-4 max-lg:border-t">
          <textarea
            className={`${BOX} min-h-24 w-full flex-1 resize-y`}
            aria-label={t("instructions_label", { name: who })}
            aria-invalid={problem?.code === "instructions_too_long"}
            placeholder={t("instructions_placeholder")}
            value={part.instructions}
            onChange={(event) => { set({ instructions: event.target.value }); }}
          />
        </div>
      </div>
    </div>
  );
}
