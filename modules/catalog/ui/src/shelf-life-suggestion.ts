// C2a: the shelf life a new product's form starts with, and where it is from: what most of the products with like Open Food
// Facts categories picked, otherwise what most of those directly in its categories did. Nothing about it is stored.
import { useQuery } from "@tanstack/react-query";
import type { FoodId, ShelfLifeId } from "@gramstock/shared/ids";
import type { CatalogApi } from "./api.tsx";

export type ShelfLifeSuggestion =
  | { readonly shelf_life_id: ShelfLifeId; readonly from: "source"; readonly product_ids: readonly FoodId[] }
  | { readonly shelf_life_id: ShelfLifeId; readonly from: "category"; readonly category_id: FoodId };

/** The value most of the list has; the first of them on a tie. */
function mostOf<Value>(values: readonly Value[]): Value | undefined {
  const counts = new Map<Value, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];
}

export function useShelfLifeSuggestion(api: CatalogApi, wanted: { readonly enabled: boolean; readonly source_categories: readonly string[]; readonly category_ids: readonly FoodId[] }): { suggestion: ShelfLifeSuggestion | null; pending: boolean } {
  const { stock } = api;
  const anything = wanted.source_categories.length > 0 || wanted.category_ids.length > 0;
  const asked = wanted.enabled && stock !== null && anything;
  const like = useQuery({
    ...api.catalog.likeProducts.queryOptions({ input: { source_categories: [...wanted.source_categories], category_ids: [...wanted.category_ids].sort() } }),
    enabled: asked,
  });
  const alike = asked ? (like.data?.alike ?? []) : [];
  const members = asked ? (like.data?.members ?? []) : [];
  const picksOf = (ids: readonly FoodId[]) =>
    stock === null || ids.length === 0
      ? { queryKey: ["no-picked-shelf-life"], queryFn: () => ({ picked: null }), enabled: false }
      : stock.mostPickedShelfLife.queryOptions({ input: { product_ids: [...new Set(ids)].sort() } });
  const byAlike = useQuery(picksOf(alike));
  const byMember = useQuery(picksOf(members.map((each) => each.food_id)));
  // A failed read suggests nothing: the suggestion is a help, and must not stop the form.
  const pending = asked && (like.isLoading || byAlike.isLoading || byMember.isLoading);

  const fromSource = alike.length > 0 ? byAlike.data?.picked : null;
  if (fromSource != null) {
    return { suggestion: { shelf_life_id: fromSource.shelf_life_id, from: "source", product_ids: fromSource.product_ids }, pending };
  }
  const fromMembers = members.length > 0 ? byMember.data?.picked : null;
  // Of several categories, the one most of those products are in names it.
  const category = fromMembers == null ? undefined : mostOf(members.filter((each) => fromMembers.product_ids.includes(each.food_id)).map((each) => each.category_id));
  return {
    suggestion: fromMembers == null || category === undefined ? null : { shelf_life_id: fromMembers.shelf_life_id, from: "category", category_id: category },
    pending,
  };
}
