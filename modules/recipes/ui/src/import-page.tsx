"use client";
// Pasting a recipe (E9a): its name and two boxes. What the boxes would become is asked of the module shortly after
// typing stops and said under them; nothing is written until Import.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useState } from "react";
import type { PastedRead } from "@gramstock/recipes-contract/inputs";
import { FoodId, newId, RecipeId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useRecipesApi } from "./api.tsx";
import { MAX_NAME } from "./editor-model.ts";
import { BackLink, BOX, FieldError, PAGE, Required } from "./editor-parts.tsx";
import { errorMessage, pasteProblemMessage, recipesErrorOf } from "./errors.ts";
import { recipesMessages, type Locale } from "./messages.ts";
import { PastePreview } from "./paste-preview.tsx";

/** How long typing has to stop before the boxes are read. */
const PAUSE = 400;

function useSettled<Value>(value: Value): Value {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => { setSettled(value); }, PAUSE);
    return () => { clearTimeout(timer); };
  }, [value]);
  return settled;
}

export function ImportPage(props: { locale: Locale; onImported: (recipeId: RecipeId) => void }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const api = useRecipesApi();
  const queryClient = useQueryClient();
  const id = useId();
  const [name, setName] = useState("");
  const [ingredients, setIngredients] = useState("");
  const [steps, setSteps] = useState("");
  // Chosen once, so sending twice never makes two recipes (ERD rule 6.8).
  const [recipeId] = useState(() => newId(RecipeId));
  const [dishId] = useState(() => newId(FoodId));
  const [failure, setFailure] = useState<unknown>(null);
  const settledIngredients = useSettled(ingredients);
  const settledSteps = useSettled(steps);
  const typed = settledIngredients.trim() !== "" || settledSteps.trim() !== "";
  const query = useQuery({
    ...api.recipes.readPasted.queryOptions({ input: { ingredients: settledIngredients, steps: settledSteps } }),
    enabled: typed,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const read: PastedRead | undefined = typed ? query.data : undefined;
  const problems = read?.problems ?? [];
  const names = { recipe: () => "…", food: () => "…" };

  const save = useMutation({
    mutationFn: () => api.recipes.importRecipe.call({ id: recipeId, output_food_id: dishId, name: name.trim(), ingredients, steps }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      props.onImported(recipeId);
    },
    onError: (error) => { setFailure(error); },
  });
  const empty = name.trim() === "" || ingredients.trim() === "" || steps.trim() === "";
  const unchecked = typed && query.isError;

  const box = (field: "ingredients" | "steps", value: string, set: (next: string) => void, count: string) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={`${id}-${field}`} className="text-sm font-medium">
        {t(field === "ingredients" ? "ingredients" : "steps")}
        <Required />
      </label>
      <p id={`${id}-${field}-hint`} className="text-sm text-muted-foreground">{t(field === "ingredients" ? "paste_ingredients_hint" : "paste_steps_hint")}</p>
      <textarea
        id={`${id}-${field}`}
        className={`${BOX} min-h-64 resize-y`}
        required
        dir="auto"
        value={value}
        aria-describedby={`${id}-${field}-hint ${id}-${field}-count`}
        onChange={(event) => {
          setFailure(null);
          set(event.target.value);
        }}
      />
      <p id={`${id}-${field}-count`} role="status" className="text-sm text-muted-foreground">{count}</p>
    </div>
  );

  return (
    <form
      className="flex flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && problems.length === 0) {
          setFailure(null);
          save.mutate();
        }
      }}
    >
      <section className={PAGE}>
        <BackLink href="/recipes">{t("title")}</BackLink>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{t("import_title")}</h1>
          <p className="text-sm text-muted-foreground">{t("import_lead")}</p>
          <p className="text-sm text-muted-foreground" aria-hidden="true">{t("required_hint")}</p>
        </div>
        <div className="flex max-w-md flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="text-sm font-medium">
            {t("name_label")}
            <Required />
          </label>
          <p id={`${id}-name-hint`} className="text-sm text-muted-foreground">{t("import_name_hint")}</p>
          <Input
            id={`${id}-name`}
            className="h-11"
            required
            dir="auto"
            maxLength={MAX_NAME}
            value={name}
            aria-describedby={`${id}-name-hint`}
            onChange={(event) => {
              setFailure(null);
              setName(event.target.value);
            }}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {box("ingredients", ingredients, setIngredients, read === undefined ? "" : [t("paste_ingredient_count", { count: read.lines.length }), ...(read.headings.length === 0 ? [] : [t("paste_headings", { count: read.headings.length })])].join(" "))}
          {box("steps", steps, setSteps, read === undefined ? "" : t(read.steps.by === "lines" ? "paste_step_count_lines" : "paste_step_count", { count: read.steps.texts.length }))}
        </div>
        {problems.map((problem, index) => <FieldError key={index} text={pasteProblemMessage(t, problem)} />)}
        {failure === null && !unchecked ? null : (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(t, failure ?? query.error, names)}</AlertDescription>
          </Alert>
        )}
        {recipesErrorOf(failure)?.code === "id_in_use" ? <a href={`/recipes/${recipeId}`} className="w-fit py-1 text-sm underline">{t("import_open_saved")}</a> : null}
        {read === undefined || (read.lines.length === 0 && read.steps.texts.length === 0) ? null : <PastePreview t={t} locale={props.locale} name={name.trim()} read={read} />}
      </section>
      <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3 md:bottom-0 md:px-6">
        <p className="me-auto text-sm text-muted-foreground">{t("import_note")}</p>
        <div className="ms-auto flex gap-2">
          <Button asChild variant="outline" className="h-11 px-4">
            <a href="/recipes">{t("cancel")}</a>
          </Button>
          <Button type="submit" className="h-11 px-5" disabled={empty || problems.length > 0 || save.isPending || save.isSuccess}>
            {save.isPending ? t("importing") : t("import_recipe")}
          </Button>
        </div>
      </div>
    </form>
  );
}
