// The foods the recipe screens name: a product as the person's pattern shows it (B19), a category by its name.
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { TemplateView } from "@gramstock/recipes-contract/inputs";
import { formatAmount } from "@gramstock/shared/format-amount";
import type { FoodId } from "@gramstock/shared/ids";
import { DEFAULT_PRODUCT_NAME_FORMAT, formatProductName } from "@gramstock/shared/product-name";
import { useRecipesApi } from "./api.tsx";

/** The default pattern stands in until the person's own has been read. */
export function useFoodName(locale: string): (view: FoodViewWire) => string {
  const api = useRecipesApi();
  const settings = useQuery(api.catalog.personSettings.queryOptions());
  const pattern = settings.data?.product_name_format ?? DEFAULT_PRODUCT_NAME_FORMAT;
  return useCallback(
    (view: FoodViewWire) => {
      if (view.kind !== "product") {
        return view.food.name;
      }
      const size = view.product.package_size;
      return formatProductName(pattern, { name: view.food.name, amount: size === null ? null : formatAmount(size, view.food.measure, locale), brand: view.product.brand });
    },
    [pattern, locale],
  );
}

/** A recipe's dish (E1). */
export function isDish(view: FoodViewWire): boolean {
  return view.kind === "product" && view.product.prepared;
}

/** What a template's part is called: its own name, or its category's or its one food's. Empty until the foods have been read. */
export function partName(part: TemplateView["parts"][number], names: ReadonlyMap<FoodId, string>): string {
  const food = part.category_id ?? part.choices[0]?.food_id;
  return part.name ?? (food === undefined ? "" : (names.get(food) ?? ""));
}

/** The name over the food's panel. It can be one the page didn't read, such as a sub-recipe's ingredient; empty until read. */
export function useOpenedFoodName(locale: string, chosen: FoodId | null, known: readonly FoodViewWire[]): string {
  const api = useRecipesApi();
  const nameOf = useFoodName(locale);
  const view = known.find((each) => each.food.id === chosen);
  const other = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: chosen === null ? [] : [chosen] } }), enabled: chosen !== null && view === undefined });
  const found = view ?? other.data?.find((each) => each.food.id === chosen);
  return found === undefined ? "" : nameOf(found);
}
