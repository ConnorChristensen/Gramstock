// A food as the person's pattern names it (B19): a product with its brand and size, a category by its name.
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { MealLabelWire } from "@gramstock/planner-contract/wire";
import { formatAmount } from "@gramstock/shared/format-amount";
import { DEFAULT_PRODUCT_NAME_FORMAT, formatProductName } from "@gramstock/shared/product-name";
import { usePlannerApi } from "./api.tsx";

/** The default pattern stands in until the person's own has been read. */
export function useNames(locale: string): { readonly meal: (label: MealLabelWire) => string; readonly food: (view: FoodViewWire) => string } {
  const api = usePlannerApi();
  const pattern = useQuery(api.catalog.personSettings.queryOptions()).data?.product_name_format ?? DEFAULT_PRODUCT_NAME_FORMAT;
  const product = useCallback(
    (name: string, brand: string | null, amount: string | null) => formatProductName(pattern, { name, brand, amount }),
    [pattern],
  );
  const meal = useCallback(
    (label: MealLabelWire) => {
      // Only a product has a size or a brand; a recipe or a category is its name.
      if (label.package_size === null && label.brand === null) {
        return label.name;
      }
      return product(label.name, label.brand, label.package_size === null ? null : formatAmount(label.package_size, label.measure, locale));
    },
    [product, locale],
  );
  const food = useCallback(
    (view: FoodViewWire) => {
      if (view.kind !== "product") {
        return view.food.name;
      }
      const size = view.product.package_size;
      return product(view.food.name, view.product.brand, size === null ? null : formatAmount(size, view.food.measure, locale));
    },
    [product, locale],
  );
  return { meal, food };
}
