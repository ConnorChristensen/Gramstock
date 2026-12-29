"use client";
// "What was it?" before it is answered (F15): any name, with the recipes and templates of that name to choose from.
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { RecipeId, RecipeTemplateId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useRecipesApi } from "./api.tsx";
import { Field, type Source } from "./log-parts.tsx";
import type { RecipesMessages } from "./messages.ts";

/** The most listed at once: past it, the person types more. */
const MOST_LISTED = 6;

/** `named` is off without a plan, where a meal can't go by a name of its own and everything is listed from the start. */
export function NameBox(props: { t: RecipesMessages; locale: string; named: boolean; name: string; onChange: (name: string) => void; choose: (source: Source) => void }) {
  const { t, named, name } = props;
  const api = useRecipesApi();
  const id = useId();
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  const templates = useQuery(api.recipes.listTemplates.queryOptions());
  const wanted = foldText(name.trim());
  // A pasted recipe that isn't converted, or one in a loop, can't be cooked.
  const all = [
    ...(recipes.data ?? []).filter((summary) => !summary.recipe.unconverted && summary.loop === null).map((summary) => ({ name: summary.recipe.name, source: { kind: "recipe", id: RecipeId.parse(summary.recipe.id) } as const })),
    ...(templates.data ?? []).map((view) => ({ name: view.template.name, source: { kind: "template", id: RecipeTemplateId.parse(view.template.id) } as const })),
  ];
  const byName = new Intl.Collator(props.locale);
  const found = named && wanted === "" ? [] : all.filter((each) => foldText(each.name).includes(wanted)).sort((a, b) => byName.compare(a.name, b.name)).slice(0, MOST_LISTED);
  const none = !named && found.length === 0 && !recipes.isPending && !templates.isPending;
  return (
    <Field label={t("log_what")} htmlFor={id} hint={t(named ? "log_what_hint" : "log_what_hint_recipe")}>
      <Input id={id} className="h-11" autoComplete="off" maxLength={200} aria-required="true" placeholder={t(named ? "log_what_placeholder" : "log_what_placeholder_recipe")} value={name} onChange={(event) => { props.onChange(event.target.value); }} />
      {recipes.isError || templates.isError ? <p role="alert" className="text-destructive">{t("recipe_failed")}</p> : null}
      {none && !recipes.isError && !templates.isError ? <p className="text-muted-foreground">{t("log_what_none")}</p> : null}
      {found.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {found.map((each) => (
            <li key={each.source.id}>
              <Button type="button" variant="outline" className="h-auto min-h-11 w-full justify-between gap-3 px-3 py-1.5 text-start whitespace-normal" onClick={() => { props.choose(each.source); }}>
                <span className="min-w-0 break-words"><bdi>{each.name}</bdi></span>
                <Badge variant="outline">{t(each.source.kind === "recipe" ? "kind_recipe" : "template_badge")}</Badge>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
