"use client";
// E11: cook mode. Gather the ingredients, then the steps in order, each with what goes into it. It changes nothing:
// "Cooked" opens the confirmation, where stock changes once it is saved. Food past its date is asked about first (D7a).
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, CookingPot, ListChecks, Timer, X } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { IngredientWire, PlannedPackageWire, RecipeViewWire } from "@gramstock/recipes-contract/wire";
import { RecipeId, type FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { amountFromZero } from "./cook-model.ts";
import { clearTicks, readTicks, saveTicks, toggled, type Ticks } from "./cook-ticks.ts";
import { clockText, remaining, timerId } from "./cook-timers.ts";
import { TimerAside, TimerStrip, useTimers, type Timers } from "./timer-panel.tsx";
import { useFoodName } from "./foods.ts";
import { amountText, scaledText } from "./format.ts";
import { byFood, sum } from "./combine.ts";
import { togetherNotes } from "./ingredient-notes.ts";
import { loopChain } from "./loop.ts";
import { PastDateQuestions, PastDateWarning, useAnsweredPlan } from "./past-dates.tsx";
import { recipesMessages, type Locale, type RecipesMessages } from "./messages.ts";
import { isUsable, type UsableLine } from "./usable.ts";

const PAGE = "mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 md:p-6";
const CARD = "rounded-xl border bg-card";

export interface CookModeProps {
  readonly locale: Locale;
  readonly recipeId: string;
  /** The finished weight being made, from "Make about"; null for the recipe's own. */
  readonly make: string | null;
  /** What the confirmation's address carries besides `make`, such as the planned meal being cooked. */
  readonly carry?: string;
}

export function CookMode(props: CookModeProps) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const id = RecipeId.safeParse(props.recipeId);
  const make = props.make === null ? null : amountFromZero(props.make);
  return id.success ? <Loader t={t} locale={props.locale} id={id.data} make={make === 0 ? null : make} carry={props.carry ?? ""} /> : <Failed t={t} back="/recipes" message={t("recipe_missing")} />;
}

function Failed(props: { t: RecipesMessages; back: string; message: string; retry?: () => void }) {
  return (
    <section className={PAGE}>
      <a href={props.back} className="w-fit py-1 text-sm underline">{props.t("title")}</a>
      <Alert variant="destructive">
        <AlertDescription>{props.message}</AlertDescription>
      </Alert>
      {props.retry === undefined ? null : <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={props.retry}>{props.t("retry")}</Button>}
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

function Loader(props: { t: RecipesMessages; locale: Locale; id: RecipeId; make: number | null; carry: string }) {
  const { t, id, make } = props;
  const api = useRecipesApi();
  const recipe = useQuery(api.recipes.getRecipe.queryOptions({ input: { id } }));
  const ids = [...new Set((recipe.data?.ingredients ?? []).filter(isUsable).map((row) => row.food_id))].sort();
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids } }), enabled: ids.length > 0 });
  const scalable = recipe.data !== undefined && recipe.data.finished.weight_g !== null && recipe.data.loop === null;
  const scaled = useQuery({ ...api.recipes.scaleRecipe.queryOptions({ input: { id, target_g: make ?? 1 } }), enabled: scalable && make !== null, placeholderData: keepPreviousData, retry: false });
  // For "300 g in the freezer"; the screen doesn't wait for it, and does without.
  const check = useQuery({ ...api.recipes.checkStock.queryOptions({ input: { id, target_g: make } }), retry: false });
  const recipes = useQuery({ ...api.recipes.listRecipes.queryOptions(), enabled: recipe.data !== undefined && recipe.data.loop !== null });
  const cookable = recipe.data !== undefined && recipe.data.loop === null && recipe.data.recipe.archived_at === null;
  const gate = useAnsweredPlan(id, scalable ? make : null, cookable);
  // Once cooking has started it isn't interrupted: what turns up later is asked in the confirmation.
  const [begun, setBegun] = useState(false);
  if (!begun && gate.plan.data !== undefined && gate.state === "ready") {
    setBegun(true);
  }
  const back = `/recipes/${id}`;
  // Said before the plan's refusal of it is.
  if (recipe.data?.recipe.unconverted === true) {
    return <Failed t={t} back={back} message={t("refused_not_converted")} />;
  }
  // A failed refetch must not take the recipe away from someone cooking from it.
  const failed = [recipe, foods, scaled, ...(begun || gate.wentAhead ? [] : [gate.plan])].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    return <Failed t={t} back={back} message={t("recipe_failed")} retry={() => { void failed.refetch(); }} />;
  }
  if (recipe.data === undefined || (ids.length > 0 && foods.data === undefined) || (scalable && make !== null && scaled.data === undefined)) {
    return <Loading t={t} />;
  }
  if (recipe.data.recipe.archived_at !== null) {
    return <Failed t={t} back={back} message={t("recipe_deleted")} />;
  }
  if (recipe.data.loop !== null) {
    const nameOf = (other: RecipeId) => (recipes.data ?? []).find((summary) => summary.recipe.id === other)?.recipe.name ?? "…";
    return <Failed t={t} back={back} message={t("loop_alert", { chain: loopChain(recipe.data.loop, nameOf) })} />;
  }
  if (!begun && !gate.wentAhead) {
    return gate.plan.data === undefined ? <Loading t={t} /> : <PastDateQuestions t={t} locale={props.locale} name={recipe.data.recipe.name} back={back} gate={gate} />;
  }
  const frozen = new Map((check.data?.lines ?? []).flatMap((line) => (line.status === "stocked" && line.frozen > 0 ? [[line.ingredient_id, line.frozen] as const] : [])));
  const amounts = new Map((make === null ? [] : (scaled.data?.ingredients ?? []).filter(isUsable)).map((row) => [row.id, row.amount]));
  return <Cooking {...props} view={recipe.data} foods={foods.data ?? []} frozen={frozen} amounts={amounts} past={gate.past} onStop={gate.forget} />;
}

interface CookingProps {
  readonly t: RecipesMessages;
  readonly locale: Locale;
  readonly id: RecipeId;
  readonly make: number | null;
  readonly carry: string;
  readonly view: RecipeViewWire;
  readonly foods: readonly FoodViewWire[];
  readonly frozen: ReadonlyMap<string, number>;
  /** The scaled amounts, by ingredient; empty for the recipe's own batch. */
  readonly amounts: ReadonlyMap<string, number>;
  /** The packages past their date that it takes from (E8a). */
  readonly past: readonly PlannedPackageWire[];
  readonly onStop: () => void;
}

/** An ingredient line as cook mode shows it. */
interface Line {
  readonly row: IngredientWire;
  /** The recipe's lines it stands for: one, or several of the same food. */
  readonly ids: readonly string[];
  readonly name: string;
  readonly amount: string;
  readonly notes: readonly string[];
}

function Cooking(props: CookingProps) {
  const { t, locale, view, make } = props;
  const nameOf = useFoodName(locale);
  const timers = useTimers(props.id);
  const after = [make === null ? "" : `make=${String(make)}`, props.carry].filter((part) => part !== "").join("&");
  const [ticks, setTicks] = useState<Ticks>(() => readTicks(props.id, make));
  const change = (patch: Partial<Ticks>) => {
    setTicks((current) => {
      const next = { ...current, ...patch };
      saveTicks(props.id, next);
      return next;
    });
  };
  const back = `/recipes/${props.id}`;
  const foods = new Map<FoodId, FoodViewWire>(props.foods.map((food) => [food.food.id, food]));
  // One line for each step's ingredient, or for all of a food's at once, as they are gathered.
  const lineOf = (rows: readonly [UsableLine, ...UsableLine[]]): Line => {
    const [row] = rows;
    const food = foods.get(row.food_id);
    const measure = food?.food.measure ?? "g";
    const amountOf = (some: readonly UsableLine[]) => {
      const scaled = some.flatMap((each) => props.amounts.get(each.id) ?? []);
      return scaled.length < some.length ? amountText(sum(some.map((each) => each.amount)), measure, locale) : scaledText(sum(scaled), measure, locale);
    };
    const freezer = props.frozen.get(row.id);
    return {
      row,
      ids: rows.map((each) => each.id),
      name: food === undefined ? "" : nameOf(food),
      amount: amountOf(rows),
      notes: [...togetherNotes(t, rows, food, () => amountOf(rows.filter((each) => each.optional))), ...(freezer === undefined ? [] : [t("in_freezer", { amount: amountText(freezer, measure, locale) })])],
    };
  };
  const usable = view.ingredients.filter(isUsable);
  const lines = usable.map((row) => lineOf([row]));
  const toGather = byFood(usable).map(lineOf);

  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  const isGathered = (line: Line) => ticks.got || line.ids.every((id) => ticks.gathered.includes(id));
  const gathered = toGather.filter(isGathered);
  const all = gathered.length === toGather.length;
  const done = view.steps.filter((step) => ticks.done.includes(step.id)).length;
  // The steps show once everything is gathered, either way of ticking it (E11), and stay once one is done.
  const started = all || done > 0;
  const open = lines.length > 0 && (ticks.ingredientsOpen ?? true);
  const making = make ?? view.finished.weight_g;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1">
      <section className={`${PAGE} min-w-0 flex-1`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold break-words">{t("cooking_title", { name: view.recipe.name })}</h1>
            {making === null ? null : <p className="text-sm text-muted-foreground">{t("cooking_making", { weight: amountText(making, "g", locale) })}</p>}
          </div>
          <Button asChild variant="outline" className="h-11 px-4">
            <a href={back} onClick={() => { clearTicks(props.id); props.onStop(); }}>
              <X className="size-4" aria-hidden="true" />
              {t("cooking_stop")}
            </a>
          </Button>
        </div>

        <PastDateWarning t={t} locale={locale} entries={props.past} />
        {lines.length === 0 ? null : (
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <h2 className="text-base font-medium">{t("ingredients")}</h2>
                <p className="text-sm text-muted-foreground" role="status">
                  {all ? t("cooking_all_gathered") : t("cooking_gathered", { done: number(gathered.length), total: number(toGather.length) })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {/* Ticking it folds the list away; unticking brings it back. */}
                <Tick label={t("cooking_got")} checked={ticks.got} onChange={(got) => { change({ got, ingredientsOpen: !got }); }} />
                <Fold open={open} label={t("cooking_show_ingredients")} onToggle={() => { change({ ingredientsOpen: !open }); }} />
              </div>
            </div>
            {!open ? null : (
              <ul className="flex flex-col divide-y border-t">
                {toGather.map((line) => {
                  const checked = isGathered(line);
                  return (
                    <li key={line.row.id}>
                      <IngredientTick
                        line={line}
                        notes={line.notes}
                        checked={checked}
                        onChange={(on) => {
                          const others = gathered.flatMap((other) => other.ids).filter((id) => !line.ids.includes(id));
                          change({ got: on && ticks.got, gathered: on ? [...others, ...line.ids] : others });
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {!started ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center">
            <ListChecks className="size-5 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">{t("cooking_steps_next")}</p>
            <p className="text-sm text-muted-foreground">{t("cooking_steps_next_hint")}</p>
          </div>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-medium">{t("steps")}</h2>
              <p className="text-sm text-muted-foreground" role="status">{t("cooking_done_count", { done: number(done), total: number(view.steps.length) })}</p>
            </div>
            <ol className="flex flex-col gap-3">
              {view.steps.map((step, index) => (
                <Step
                  key={step.id}
                  t={t}
                  step={step}
                  number={index + 1}
                  lines={lines.filter((line) => line.row.step_id === step.id)}
                  ticks={ticks}
                  change={change}
                  locale={locale}
                  timers={timers}
                />
              ))}
            </ol>
          </>
        )}
      </section>
      <TimerAside t={t} timers={timers} />
      </div>
      <div className="sticky bottom-14 z-10 md:bottom-0">
      <TimerStrip t={t} timers={timers} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-background p-4 md:px-6">
        <p className="text-sm text-muted-foreground">{t("cooking_footer")}</p>
        <Button asChild className="ms-auto h-11 px-4">
          <a href={`/log?recipe=${props.id}${after === "" ? "" : `&${after}`}`}>
            <CookingPot className="size-4" aria-hidden="true" />
            {t("cooked")}
          </a>
        </Button>
      </div>
      </div>
    </div>
  );
}

function Step(props: { t: RecipesMessages; step: RecipeViewWire["steps"][number]; number: number; lines: readonly Line[]; ticks: Ticks; change: (patch: Partial<Ticks>) => void; locale: string; timers: Timers }) {
  const { t, step, ticks, change } = props;
  const done = ticks.done.includes(step.id);
  const open = !ticks.shut.includes(step.id);
  const headingId = useId();
  return (
    <li className={CARD} aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className={`text-base font-medium ${done ? "text-muted-foreground" : ""}`}>{t("cooking_step", { number: props.number })}</h3>
          {open ? null : <p className="truncate text-sm text-muted-foreground">{step.text}</p>}
        </div>
        <Tick
          label={t("cooking_done")}
          checked={done}
          describedBy={headingId}
          onChange={(on) => { change({ done: toggled(ticks.done, step.id, on), shut: toggled(ticks.shut, step.id, on) }); }}
        />
        <Fold open={open} label={t("cooking_show_step", { number: props.number })} onToggle={() => { change({ shut: toggled(ticks.shut, step.id, open) }); }} />
      </div>
      {!open ? null : (
        <div className="flex flex-col gap-3 border-t p-4">
          {props.lines.length === 0 ? null : (
            <ul aria-label={t("step_ingredients", { number: props.number })} className="flex flex-col rounded-lg bg-muted/50">
              {props.lines.map((line) => (
                <li key={line.row.id}>
                  <IngredientTick line={line} notes={[]} checked={ticks.used.includes(line.row.id)} onChange={(on) => { change({ used: toggled(ticks.used, line.row.id, on) }); }} />
                </li>
              ))}
            </ul>
          )}
          <p className="text-base leading-relaxed break-words whitespace-pre-line">{step.text}</p>
          {step.timers.length === 0 ? null : (
            <div className="flex flex-wrap gap-2">
              {step.timers.map((timer, index) => (
                <TimerButton key={index} t={t} locale={props.locale} timers={props.timers} id={timerId(step.id, index)} name={timer.name} seconds={timer.seconds} step={props.number} />
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** "Start Simmer, 40 min"; once started it says what is left, and takes the person to the timer. */
function TimerButton(props: { t: RecipesMessages; locale: string; timers: Timers; id: string; name: string; seconds: number; step: number }) {
  const { t, timers, id, name, seconds } = props;
  const running = timers.list.find((timer) => timer.id === id);
  const left = running === undefined ? 0 : remaining(running, timers.now);
  const up = running !== undefined && left <= 0;
  const length = () => {
    const parts = [
      [Math.floor(seconds / 3600), "length_hours"],
      [Math.floor(seconds / 60) % 60, "length_minutes"],
      [seconds % 60, "length_seconds"],
    ] as const;
    return parts.flatMap(([count, key]) => (count === 0 ? [] : [t(key, { count: new Intl.NumberFormat(props.locale).format(count) })])).join(" ");
  };
  return (
    <Button
      type="button"
      variant="outline"
      className={`h-auto min-h-11 max-w-full px-4 py-2 whitespace-normal tabular-nums ${running === undefined ? "" : "bg-muted"} ${up ? "border-destructive text-destructive hover:text-destructive" : ""}`}
      onClick={() => {
        if (running === undefined) {
          timers.start({ id, name, seconds, step: props.step });
        } else {
          timers.show(id);
        }
      }}
    >
      <Timer className="size-4" aria-hidden="true" />
      {running === undefined
        ? t("timer_start", { name, length: length() })
        : up
          ? t("timer_button_up", { name })
          : running.left === null
            ? t("timer_button_left", { name, time: clockText(left) })
            : t("timer_button_paused", { name, time: clockText(left) })}
    </Button>
  );
}

/** One ingredient with its box; the whole line ticks it, as a finger in a kitchen needs. */
function IngredientTick(props: { line: Line; notes: readonly string[]; checked: boolean; onChange: (checked: boolean) => void }) {
  const { line } = props;
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2">
      <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={props.checked} onChange={(event) => { props.onChange(event.target.checked); }} />
      <span className="w-20 shrink-0 text-end text-base font-semibold">{line.amount}</span>
      <span className={`flex min-w-0 flex-col ${props.checked ? "line-through opacity-60" : ""}`}>
        <span className="text-base break-words">{line.name}</span>
        {props.notes.map((note) => (
          <span key={note} className="text-sm break-words text-muted-foreground">{note}</span>
        ))}
      </span>
    </label>
  );
}

function Tick(props: { label: ReactNode; checked: boolean; describedBy?: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
      <input type="checkbox" className="size-6 accent-primary" checked={props.checked} aria-describedby={props.describedBy} onChange={(event) => { props.onChange(event.target.checked); }} />
      {props.label}
    </label>
  );
}

function Fold(props: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="size-11" aria-expanded={props.open} aria-label={props.label} onClick={props.onToggle}>
      {props.open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
    </Button>
  );
}
