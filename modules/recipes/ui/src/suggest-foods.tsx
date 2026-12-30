"use client";
// E9a: "Suggest foods" in the recipe editor. It reads the waiting lines again as pasting would, fills the foods found
// by name, and asks the shell's suggester, if it has one, about the rest (K6). It is its own flow: pasting and saving
// don't know about it, and it writes nothing.
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, RecipeIngredientId } from "@gramstock/shared/ids";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useRecipesApi } from "./api.tsx";
import type { Draft, Line } from "./editor-model.ts";
import type { RecipesMessages } from "./messages.ts";
import { applySuggestions, clearSuggestions, isSuggested, waitingForFood, type Offer, type Waiting } from "./suggest-model.ts";

/** What a shell may add: something that knows more than the names, such as the AI helpers (K6). */
export interface FoodSuggester {
  /** Whether it is on now. Without it, only the names are used. */
  readonly on: boolean;
  /** A food for each line, or null, in the order asked. */
  readonly suggest: (lines: readonly string[]) => Promise<readonly (FoodId | null)[]>;
  /** A refusal of `suggest`, in words. */
  readonly explain: (error: unknown) => string;
  /** What `suggest` would give away, for the person to open beside the button. */
  readonly disclosure: (lines: readonly string[]) => ReactNode;
}

/** What to say on a line: its food was suggested, or nothing was found for it. */
export type SuggestionMark = "suggested" | "none" | null;

export interface SuggestOptions {
  readonly draft: Draft;
  readonly change: (next: (draft: Draft) => Draft) => void;
  /** A food's measure, or undefined for one that can't go in this recipe. */
  readonly measureOf: (food: FoodId) => Measure | undefined;
  readonly locale: string;
  readonly suggester?: FoodSuggester | undefined;
}

export function useSuggestions(options: SuggestOptions) {
  const api = useRecipesApi();
  const [offers, setOffers] = useState<ReadonlyMap<RecipeIngredientId, Offer>>(new Map());
  const [asked, setAsked] = useState<ReadonlySet<RecipeIngredientId>>(new Set());
  const [refusal, setRefusal] = useState<string | null>(null);
  // A reply is put on the draft as it is when it arrives, not as it was when asked.
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const fill = (found: ReadonlyMap<RecipeIngredientId, FoodId>) => {
    const { draft, change, measureOf, locale } = latest.current;
    const result = applySuggestions(draft, found, measureOf, locale);
    if (result.offers.size > 0) {
      change(() => result.draft);
      latest.current = { ...latest.current, draft: result.draft };
      setOffers((current) => new Map([...current, ...result.offers]));
    }
  };

  const found = (waiting: readonly Waiting[], foods: readonly (FoodId | null | undefined)[]) =>
    new Map(waiting.flatMap((line, index) => {
      const food = foods[index] ?? null;
      return food === null ? [] : [[line.id, food] as const];
    }));

  const suggest = useMutation({
    mutationFn: async (waiting: readonly Waiting[]) => {
      setRefusal(null);
      const read = await api.recipes.readPasted.call({ ingredients: waiting.map((line) => line.text).join("\n"), steps: "" });
      const named = found(waiting, read.lines.map((line) => line.food_id));
      fill(named);
      const { suggester } = latest.current;
      const left = waiting.filter((line) => !named.has(line.id));
      if (suggester?.on !== true || left.length === 0) {
        return;
      }
      // What was found by name stays when the suggester can't answer.
      try {
        fill(found(left, await suggester.suggest(left.map((line) => line.text))));
      } catch (error) {
        setRefusal(suggester.explain(error));
      }
    },
    onSettled: (_data, _error, waiting) => {
      setAsked((current) => new Set([...current, ...waiting.map((line) => line.id)]));
    },
  });

  const waiting = waitingForFood(options.draft);
  const lines = options.draft.steps.flatMap((step) => step.lines);
  const suggested = lines.filter((line) => isSuggested(line, offers)).length;
  const answered = !suggest.isPending && !suggest.isError && refusal === null;
  return {
    waiting: waiting.length,
    suggested,
    asked: asked.size > 0 && !suggest.isPending,
    busy: suggest.isPending,
    failed: suggest.isError,
    refusal: suggest.isPending ? null : refusal,
    disclosure: options.suggester?.on === true && waiting.length > 0 ? options.suggester.disclosure(waiting.map((line) => line.text)) : null,
    suggest: () => {
      suggest.mutate(waiting);
    },
    clear: () => {
      options.change((draft) => clearSuggestions(draft, offers));
      setOffers(new Map());
      setAsked(new Set());
      setRefusal(null);
    },
    markOf: (line: Line): SuggestionMark => {
      if (isSuggested(line, offers)) {
        return "suggested";
      }
      return answered && line.food === null && asked.has(line.id) ? "none" : null;
    },
  };
}

export type Suggestions = ReturnType<typeof useSuggestions>;

/** The button, with what came of it. Nothing while no pasted line lacks a food and nothing suggested is left. */
export function SuggestFoods(props: { t: RecipesMessages; suggestions: Suggestions }) {
  const { t, suggestions } = props;
  if (suggestions.waiting === 0 && suggestions.suggested === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {suggestions.waiting === 0 ? null : (
          <Button type="button" variant="outline" className="h-11 px-4 md:h-9" disabled={suggestions.busy} onClick={suggestions.suggest}>
            {t(suggestions.busy ? "suggest_busy" : "suggest_foods")}
          </Button>
        )}
        {suggestions.suggested === 0 ? null : (
          <Button type="button" variant="ghost" className="h-11 px-4 md:h-9" disabled={suggestions.busy} onClick={suggestions.clear}>
            {t("suggest_clear")}
          </Button>
        )}
        {suggestions.disclosure}
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {suggestions.asked && !suggestions.failed ? t("suggest_result", { count: suggestions.suggested }) : ""}
      </p>
      {suggestions.failed || suggestions.refusal !== null ? (
        <Alert variant="destructive">
          <AlertDescription>{suggestions.refusal ?? t("suggest_failed")}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

export function SuggestionNote(props: { t: RecipesMessages; mark: SuggestionMark }) {
  return props.mark === null ? null : <p className="text-sm font-medium">{props.t(props.mark === "suggested" ? "suggest_mark" : "suggest_none")}</p>;
}
