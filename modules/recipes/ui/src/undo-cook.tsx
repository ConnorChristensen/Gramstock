"use client";
// F8a: undo beside when a recipe was last cooked, or why it can't be undone.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import type { CookWire } from "@gramstock/recipes-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { useRecipesApi } from "./api.tsx";
import { errorMessage, stockRefusalMessage } from "./errors.ts";
import { useFoodName } from "./foods.ts";
import type { Locale, RecipesMessages } from "./messages.ts";

export function UndoCook(props: { t: RecipesMessages; locale: Locale; cook: CookWire; recipeName: string }) {
  const { t, cook } = props;
  const api = useRecipesApi();
  const queries = useQueryClient();
  const nameOf = useFoodName(props.locale);
  const check = useQuery(api.recipes.checkUndo.queryOptions({ input: { cook_id: cook.id } }));
  const blocked = check.data?.blocked ?? null;
  const named = blocked?.code === "cook_package_removed" ? [blocked.product_id] : [];
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: named } }), enabled: named.length > 0 });
  const foodName = (id: FoodId) => {
    const food = (foods.data ?? []).find((view) => view.food.id === id);
    return food === undefined ? "…" : nameOf(food);
  };
  const names = { recipe: () => props.recipeName, food: foodName };
  const undo = useMutation(api.recipes.undoCook.mutationOptions({ onSettled: () => queries.invalidateQueries() }));
  if (check.data === undefined) {
    return null;
  }
  if (blocked !== null) {
    return <p className="text-sm text-muted-foreground">{stockRefusalMessage(t, blocked, names)}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="ghost" className="h-11 px-3" disabled={undo.isPending} onClick={() => { undo.mutate({ cook_id: cook.id }); }}>
        <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        {t("undo_cook")}
      </Button>
      {undo.error === null ? null : <p role="alert" className="text-sm text-destructive">{errorMessage(t, undo.error, names)}</p>}
    </div>
  );
}
