"use client";
// "What was it?" for a meal that isn't a recipe (F15): any name, with the recipes of that name to choose from.
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { RecipeId } from "@gramstock/shared/ids";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useRecipesApi } from "./api.tsx";
import { Field } from "./log-parts.tsx";
import type { RecipesMessages } from "./messages.ts";

export function NameBox(props: { t: RecipesMessages; name: string; onChange: (name: string) => void; choose: (recipe: RecipeId) => void }) {
  const { t, name } = props;
  const api = useRecipesApi();
  const id = useId();
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  const wanted = name.trim().toLocaleLowerCase();
  // A pasted recipe that isn't converted, or one in a loop, can't be cooked.
  const found = wanted === "" ? [] : (recipes.data ?? []).filter((summary) => !summary.recipe.unconverted && summary.loop === null && summary.recipe.name.toLocaleLowerCase().includes(wanted)).slice(0, 6);
  return (
    <Field label={t("log_what")} htmlFor={id} hint={t("log_what_hint")}>
      <Input id={id} className="h-11" autoComplete="off" maxLength={200} aria-required="true" placeholder={t("log_what_placeholder")} value={name} onChange={(event) => { props.onChange(event.target.value); }} />
      {found.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {found.map((summary) => (
            <li key={summary.recipe.id}>
              <Button type="button" variant="outline" className="h-auto min-h-11 w-full justify-between gap-3 px-3 py-1.5 text-start whitespace-normal" onClick={() => { props.choose(RecipeId.parse(summary.recipe.id)); }}>
                <span className="min-w-0 break-words"><bdi>{summary.recipe.name}</bdi></span>
                <Badge variant="outline">{t("kind_recipe")}</Badge>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
