"use client";
// E9c: an imported recipe is taken from its original measurements to grams and millilitres as it is measured out:
// each original line with a box for the amount. Start cooking saves them, which converts a pasted recipe and verifies
// an AI one, and goes on to cook mode. The ticks are only for keeping one's place.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChefHat } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { DensityViewWire, FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { IngredientWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { RecipeId, type FoodId, type RecipeIngredientId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useRecipesApi } from "./api.tsx";
import { farFrom, proposalOf, typedAmount, volumeOf, type Proposal } from "./convert-model.ts";
import { BackLink, EditorSkeleton, Notice, StaleNotice, useOpenedWith } from "./editor-parts.tsx";
import { mayMean, newFood, type LineFood } from "./editor-model.ts";
import { errorMessage, type Names } from "./errors.ts";
import { FoodPicker, type FoodChoice } from "./food-picker.tsx";
import { useFoodName } from "./foods.ts";
import { numberText } from "./format.ts";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6";
const CARD = "rounded-xl border bg-card";

export interface ConvertPageProps {
  readonly locale: Locale;
  readonly recipeId: string;
  /** Called once the amounts are saved: the shell goes on to cook mode. */
  readonly onCook: (recipeId: RecipeId) => void;
}

export function ConvertPage(props: ConvertPageProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeId.safeParse(props.recipeId);
  // Reloading starts again from what is stored.
  const [round, setRound] = useState(0);
  return id.success ? <Loader key={round} {...props} t={t} id={id.data} onReload={() => { setRound(round + 1); }} /> : <Notice t={t} text={t("recipe_missing")} />;
}

function Loader(props: ConvertPageProps & { t: RecipesMessages; id: RecipeId; onReload: () => void }) {
  const { t } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id: props.id } }));
  const opened = useOpenedWith(recipe.data, recipe.isFetching);
  const ids = [...new Set((opened?.ingredients ?? []).flatMap((row) => row.food_id ?? []))].sort();
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0 });
  const listed = useQuery(api.catalog.listFoods.queryOptions());
  const failed = [recipe, foods, listed].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    return <Notice t={t} text={t("recipe_failed")} retry={() => { void failed.refetch(); }} />;
  }
  if (opened === null || listed.data === undefined || (ids.length > 0 && foods.data === undefined)) {
    return <EditorSkeleton t={t} />;
  }
  if (opened.recipe.archived_at !== null) {
    return <Notice t={t} text={t("recipe_deleted")} />;
  }
  if (!opened.recipe.unconverted && !opened.recipe.unverified) {
    return (
      <section className={PAGE}>
        <Alert>
          <AlertDescription>{t("convert_done")}</AlertDescription>
        </Alert>
        <a href={`/recipes/${opened.recipe.id}`} className="w-fit py-1 text-sm underline">{opened.recipe.name}</a>
      </section>
    );
  }
  return <Lines {...props} view={opened} latest={recipe.data ?? null} used={foods.data ?? []} listed={listed.data} />;
}

/** What the person has done on one line. `value` is null while the box holds what it opened with. */
interface Entry {
  readonly food?: LineFood | null;
  readonly value: string | null;
  readonly ticked: boolean;
  /** What was answered to the density question, for the value it was asked about. */
  readonly answer?: { readonly value: string; readonly update: boolean } | undefined;
}

const UNTOUCHED: Entry = { value: null, ticked: false };

/** A line as shown. */
interface Line {
  readonly row: IngredientWire;
  readonly entry: Entry;
  readonly food: LineFood | null;
  /** The food's name, or null while there is none. */
  readonly name: string | null;
  readonly measure: "g" | "ml";
  readonly original: string;
  readonly value: string;
  readonly amount: number | null;
  /** What AI worked out, on an AI recipe. */
  readonly suggested: number | null;
  readonly far: "more" | "less" | null;
  readonly proposal: Proposal | null;
  /** Whether the line asks for its food: it had none that can be used. */
  readonly asks: boolean;
}

function Lines(props: ConvertPageProps & { t: RecipesMessages; view: RecipeViewWire; latest: RecipeViewWire | null; used: readonly FoodViewWire[]; listed: readonly FoodViewWire[]; onReload: () => void }) {
  const { t, locale, view } = props;
  const api = useRecipesApi();
  const queryClient = useQueryClient();
  const nameOf = useFoodName(locale);
  const id = useId();
  const [entries, setEntries] = useState<ReadonlyMap<RecipeIngredientId, Entry>>(new Map());
  // Nothing is said about an amount while it is being typed.
  const [typing, setTyping] = useState<RecipeIngredientId | null>(null);
  const [made, setMade] = useState<ReadonlySet<FoodId>>(new Set());
  const [failure, setFailure] = useState<unknown>(null);
  const ai = view.recipe.unverified;

  const views = new Map<FoodId, FoodViewWire>([...props.listed, ...props.used].map((each) => [each.food.id, each]));
  const usable = (food: FoodId | null): LineFood | null => (food === null || (views.get(food)?.food.archived_at ?? null) !== null ? null : { kind: "existing", id: food });
  const foodOf = (row: IngredientWire): LineFood | null => {
    const entry = entries.get(row.id);
    return entry?.food === undefined ? usable(row.food_id) : entry.food;
  };
  const densityIds = [...new Set(view.ingredients.flatMap((row) => { const food = foodOf(row); return food?.kind === "existing" ? [food.id] : []; }))].sort();
  const densities = useQuery({ ...api.catalog.densities.queryOptions({ input: { ids: densityIds } }), enabled: ai && densityIds.length > 0 });
  const found = new Map<FoodId, DensityViewWire>((densities.data ?? []).map((each) => [each.food_id, each]));

  const stated = new Map(view.stated.map((each) => [each.ingredient_id, each]));
  // The densities the lines above give a food, which the next line of it is held against.
  const proposed = new Map<FoodId, number>();
  const lines: Line[] = view.ingredients.map((row) => {
    const entry = entries.get(row.id) ?? UNTOUCHED;
    const food = foodOf(row);
    const known = food?.kind === "existing" ? views.get(food.id) : undefined;
    const measure = food?.kind === "new" ? food.measure : (known?.food.measure ?? "g");
    const name = food === null ? null : food.kind === "new" ? food.name : known === undefined ? "…" : nameOf(known);
    // E9a: a pasted line's own amount is filled in where it is in the food's measure.
    const own = stated.get(row.id);
    const opening = row.amount ?? (food !== null && own?.measure === measure ? own.amount : null);
    const value = entry.value ?? numberText(opening, locale);
    const amount = typedAmount(value);
    const suggested = ai ? row.amount : null;
    const far = amount === null || suggested === null ? null : farFrom(amount, suggested);
    // B8: only a weight the person typed, for a volume, of a food in grams, says anything about its density.
    const ml = volumeOf(row.original_amount, row.original_unit);
    let proposal: Proposal | null = null;
    if (suggested !== null && amount !== null && amount !== suggested && far === null && ml !== null && food !== null && measure === "g") {
      const density = food.kind === "new" ? null : found.get(food.id);
      if (density !== undefined) {
        const current = proposed.get(food.id) ?? (density === null || density.kind === "unset" || density.kind === "conflict" ? null : density.density);
        proposal = proposalOf(amount, ml, current);
        if (proposal !== null && (proposal.kind === "sets" || (entry.answer?.value === value && entry.answer.update))) {
          proposed.set(food.id, proposal.density);
        }
      }
    }
    return { row, entry, food, name, measure, original: row.original_text ?? name ?? "…", value, amount, suggested, far, proposal, asks: usable(row.food_id) === null };
  });

  const set = (line: RecipeIngredientId, patch: Partial<Entry>) => { setEntries((current) => new Map(current).set(line, { ...(current.get(line) ?? UNTOUCHED), ...patch })); };

  const choices: FoodChoice[] = [
    // A category typed for one line can be chosen on the next.
    ...lines.flatMap((line) => (line.food?.kind === "new" ? [{ food: line.food, kind: "category" as const, label: line.food.name, name: line.food.name }] : [])),
    ...props.listed
      .filter((each) => each.food.id !== view.recipe.output_food_id)
      .map((each): FoodChoice => ({ food: { kind: "existing", id: each.food.id }, kind: each.kind, label: nameOf(each), name: each.food.name })),
  ];

  const wrong = lines.some((line) => line.value.trim() !== "" && line.amount === null);
  const left = lines.filter((line) => line.food === null || line.amount === null).length;
  const ticked = lines.filter((line) => line.entry.ticked).length;

  const save = useMutation({
    mutationFn: async () => {
      const ready = lines.flatMap((line) => (line.food === null || line.amount === null ? [] : [{ line, food: line.food, amount: line.amount }]));
      const fresh = new Set(made);
      for (const { food } of ready) {
        if (food.kind === "new" && !fresh.has(food.id)) {
          await api.catalog.createFood.call({ kind: "category", id: food.id, name: food.name, measure: food.measure, parents: [] });
          fresh.add(food.id);
          setMade(new Set(fresh));
        }
      }
      await api.recipes.convertRecipe.call({ id: view.recipe.id, expected_updated_at: view.recipe.updated_at, lines: ready.map(({ line, food, amount }) => ({ id: line.row.id, food_id: food.id, amount })) });
      // The densities after the recipe: nothing about a food changes where the recipe couldn't be saved.
      if (proposed.size > 0) {
        for (const each of await api.catalog.getFoods.call({ ids: [...proposed.keys()] })) {
          const density = proposed.get(each.food.id);
          if (density !== undefined && density !== each.food.density_g_per_ml) {
            await api.catalog.updateFood.call({ id: each.food.id, expected_updated_at: each.food.updated_at, density });
          }
        }
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      props.onCook(view.recipe.id);
    },
    onError: async (error) => {
      setFailure(error);
      await queryClient.invalidateQueries();
    },
  });

  const names: Names = {
    recipe: () => view.recipe.name,
    food: (food) => {
      const each = views.get(food);
      return each === undefined ? "…" : nameOf(each);
    },
  };
  const stale = !save.isPending && !save.isSuccess && failure === null && props.latest !== null && props.latest.recipe.updated_at !== view.recipe.updated_at;
  const blocked = left > 0 || wrong || (ai && densityIds.length > 0 && densities.data === undefined);

  return (
    <form
      noValidate
      className="flex min-h-full flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        setFailure(null);
        if (!blocked && !save.isPending && !save.isSuccess) {
          save.mutate();
        }
      }}
    >
      <section className={`${PAGE} flex-1`}>
        <div className="flex flex-col gap-1">
          <BackLink href={`/recipes/${view.recipe.id}`}>{view.recipe.name}</BackLink>
          <h1 className="text-2xl font-semibold break-words">{t("convert_title", { name: view.recipe.name })}</h1>
          <p className="text-sm text-muted-foreground">{t("convert_lead")}</p>
        </div>
        {stale ? <StaleNotice t={t} onReload={props.onReload} /> : null}
        {failure === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(t, failure, names)}</AlertDescription>
          </Alert>
        )}
        <section aria-labelledby={`${id}-ingredients`} className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
            <h2 id={`${id}-ingredients`} className="font-medium">{t("ingredients")}</h2>
            <p aria-live="polite" className="text-sm text-muted-foreground">{t("convert_count", { ticked, total: lines.length })}</p>
          </div>
          <ul>
            {lines.map((line) => {
              const unit = line.measure;
              const needs = line.food === null || line.amount === null;
              const bad = line.value.trim() !== "" && line.amount === null;
              const idle = typing !== line.row.id;
              const answered = line.entry.answer?.value === line.value ? line.entry.answer : null;
              const sub =
                line.name === null
                  ? t("convert_no_food")
                  : idle && line.proposal?.kind === "sets"
                    ? t("convert_sets", { name: line.name, density: numberText(line.proposal.density, locale) })
                    : line.suggested === null
                      ? line.name
                      : t("convert_suggested", { name: line.name, amount: numberText(line.suggested, locale), unit });
              const meant = (choice: FoodChoice) => (mayMean(line.original, choice.name) ? 0 : 1);
              return (
                <li key={line.row.id} className={`flex flex-col gap-2 border-b px-4 py-3 last:border-b-0 ${needs ? "bg-muted/50" : ""}`}>
                  <div className="flex items-center gap-3">
                    <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="size-5 shrink-0 accent-primary" aria-label={t("convert_tick", { original: line.original })} checked={line.entry.ticked} onChange={(event) => { set(line.row.id, { ticked: event.target.checked }); }} />
                      <span className="min-w-0">
                        <span className={`block text-base break-words ${line.entry.ticked ? "line-through opacity-60" : ""}`} dir="auto">{line.original}</span>
                        <span className="block text-sm text-muted-foreground break-words">{sub}</span>
                      </span>
                    </label>
                    <div className="flex shrink-0 items-center gap-2">
                      <Input
                        className="h-11 w-20 text-end"
                        inputMode="decimal"
                        aria-label={t(unit === "ml" ? "convert_ml" : "convert_grams", { name: line.name ?? line.original })}
                        aria-invalid={bad && idle}
                        value={line.value}
                        onChange={(event) => { const value = event.target.value; set(line.row.id, { value, ticked: value.trim() !== "" }); setTyping(line.row.id); }}
                        onFocus={() => { setTyping(line.row.id); }}
                        onBlur={() => { setTyping(null); }}
                        onKeyDown={(event) => {
                          // Enter finishes the box; it never starts cooking from here.
                          if (event.key === "Enter") {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                      />
                      <span className="w-6 text-sm text-muted-foreground">{unit}</span>
                    </div>
                  </div>
                  {!line.asks ? null : (
                    <div className="flex flex-col gap-1.5 ps-8 text-sm">
                      <span className="font-medium">{t("convert_which")}</span>
                      <FoodPicker
                        t={t}
                        label={t("convert_which")}
                        placeholder={t("convert_search")}
                        chosen={line.name ?? ""}
                        isNew={line.food?.kind === "new" && !made.has(line.food.id)}
                        autoFocus={false}
                        invalid={false}
                        choices={line.food === null ? choices.toSorted((a, b) => meant(a) - meant(b)) : choices}
                        loading={false}
                        failed={false}
                        onChoose={(food) => { set(line.row.id, { food }); }}
                        onCreate={(name) => { set(line.row.id, { food: newFood(name) }); }}
                      />
                    </div>
                  )}
                  {bad && idle ? <p role="alert" className="ps-8 text-sm text-destructive">{t("convert_bad", { example: numberText(line.suggested ?? 150, locale) })}</p> : null}
                  {line.far !== null && idle ? <p role="alert" className="ps-8 text-sm font-medium">{t(`convert_${line.far}_${unit}`, { original: line.original })}</p> : null}
                  {idle && line.proposal?.kind === "differs" && line.name !== null && line.amount !== null ? (
                    answered === null ? (
                      <div role="group" aria-label={t("convert_density_title", { name: line.name })} className="ms-8 flex flex-col gap-2 rounded-lg border p-3 text-sm">
                        <p className="font-medium">{t("convert_density_title", { name: line.name })}</p>
                        <p className="text-muted-foreground">{t("convert_density_body", { current: numberText(line.proposal.current, locale), amount: numberText(line.amount, locale), original: line.original, density: numberText(line.proposal.density, locale) })}</p>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" className="h-11 px-4" onClick={() => { set(line.row.id, { answer: { value: line.value, update: true } }); }}>{t("convert_update", { density: numberText(line.proposal.density, locale) })}</Button>
                          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { set(line.row.id, { answer: { value: line.value, update: false } }); }}>{t("convert_keep", { density: numberText(line.proposal.current, locale) })}</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 ps-8 text-sm">
                        <p role="status">
                          {answered.update
                            ? t("convert_will_update", { density: numberText(line.proposal.density, locale) })
                            : t("convert_kept", { density: numberText(line.proposal.current, locale), amount: numberText(line.amount, locale) })}
                        </p>
                        <Button type="button" variant="ghost" className="h-11 px-3" aria-label={t("convert_undo_label", { name: line.name })} onClick={() => { set(line.row.id, { answer: undefined }); }}>{t("convert_undo")}</Button>
                      </div>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      </section>
      {/* Above the phone's navigation bar, as the editor's bar with Save is. */}
      <div className="sticky bottom-14 z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 py-3 md:bottom-0 md:px-6">
        <p role="status" className="me-auto text-sm text-muted-foreground">{wrong ? t("convert_bar_wrong") : left > 0 ? t("convert_bar_left", { count: left }) : t("convert_bar_ready")}</p>
        <div className="ms-auto flex gap-2">
          <Button asChild variant="outline" className="h-11 px-4">
            <a href={`/recipes/${view.recipe.id}`}>{t("cancel")}</a>
          </Button>
          <Button type="submit" className="h-11 px-5" disabled={blocked || save.isPending || save.isSuccess}>
            <ChefHat className="size-4" aria-hidden="true" />
            {save.isPending ? t("saving") : t("start_cooking")}
          </Button>
        </div>
      </div>
    </form>
  );
}
