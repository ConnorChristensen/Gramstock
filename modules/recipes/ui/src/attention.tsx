"use client";
// What recipes puts under "Needs attention" on Home (H2): what was being cooked when stock ran short (D11), and how
// many recipes and templates can be made now (E8), which links to them.
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { CookId } from "@gramstock/shared/ids";
import { AttentionLine } from "@gramstock/ui/components/attention-line";
import { Badge } from "@gramstock/ui/components/badge";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useRecipesApi } from "./api.tsx";
import { recipesMessages, type Locale } from "./messages.ts";

/** The recipe of a cook that ran short, and its day. `otherwise` stands for a cook that is no recipe's, such as eating a food. */
export function ShortRecipe(props: { locale: Locale; cookId: CookId; date: string; otherwise: string }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const api = useRecipesApi();
  // A cook recipes doesn't have is refused, and asking again wouldn't change that.
  const cook = useQuery({ ...api.recipes.getCook.queryOptions({ input: { cook_id: props.cookId } }), retry: false });
  const id = cook.data?.recipe_id;
  const recipe = useQuery({ ...api.recipes.getRecipe.queryOptions({ input: { id: id ?? "" } }), enabled: id !== undefined });
  return recipe.data === undefined ? props.otherwise : <bdi>{t("attention_short_recipe", { recipe: recipe.data.recipe.name, date: props.date })}</bdi>;
}

export function CookableLine(props: { locale: Locale }) {
  const t = useMemo(() => recipesMessages(props.locale), [props.locale]);
  const api = useRecipesApi();
  // Counted as the recipe list counts "Cookable now", so the line and the list it opens agree.
  const cookable = useQuery(api.recipes.cookableNow.queryOptions());
  const recipes = useQuery(api.recipes.listRecipes.queryOptions());
  const templates = useQuery(api.recipes.listTemplates.queryOptions());
  if (cookable.data === undefined || recipes.data === undefined || templates.data === undefined) {
    return (
      <li className="px-4 py-2">
        {cookable.isError || recipes.isError || templates.isError ? (
          <p role="alert" className="text-sm text-destructive">{t("list_failed")}</p>
        ) : (
          <div role="status">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-10 w-full" />
          </div>
        )}
      </li>
    );
  }
  // Without stock there is nothing to say.
  if (cookable.data === null) {
    return null;
  }
  const listed = new Set<string>([...recipes.data.map((row) => row.recipe.id), ...templates.data.map((row) => row.template.id)]);
  const count =
    cookable.data.recipes.filter((row) => listed.has(row.recipe_id) && row.missing?.length === 0).length +
    cookable.data.templates.filter((row) => listed.has(row.template_id) && row.missing?.length === 0).length;
  return count === 0 ? null : <AttentionLine href="/recipes?filter=cookable" title={t("attention_cookable", { count })} detail={t("attention_cookable_detail")} badge={<Badge variant="secondary">{t("title")}</Badge>} />;
}
