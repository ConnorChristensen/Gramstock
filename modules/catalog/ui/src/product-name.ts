// How the catalog's screens name a food (B19): a product as the person's pattern shows it, a category by its name.
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import { formatAmount } from "@gramstock/shared/format-amount";
import { DEFAULT_PRODUCT_NAME_FORMAT, formatProductName } from "@gramstock/shared/product-name";
import { useCatalogApi } from "./api.tsx";

/** The default pattern stands in until the person's own has been read. */
export function useFoodName(locale: string): (view: FoodViewWire) => string {
  const api = useCatalogApi();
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
