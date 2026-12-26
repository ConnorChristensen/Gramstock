// The names of the foods a figure is about: a product as the person's pattern shows it (B19), a category by its name.
import { useQuery } from "@tanstack/react-query";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import { formatAmount } from "@gramstock/shared/format-amount";
import type { FoodId } from "@gramstock/shared/ids";
import { DEFAULT_PRODUCT_NAME_FORMAT, formatProductName } from "@gramstock/shared/product-name";
import { useNutritionApi } from "./api.tsx";

/** "…" until the food has been read. */
export function useFoodNames(locale: string, ids: readonly FoodId[]): (id: FoodId) => string {
  const api = useNutritionApi();
  const wanted = [...new Set(ids)].sort();
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: wanted } }), enabled: wanted.length > 0 });
  const settings = useQuery(api.catalog.personSettings.queryOptions());
  const pattern = settings.data?.product_name_format ?? DEFAULT_PRODUCT_NAME_FORMAT;
  const nameOf = (view: FoodViewWire): string => {
    if (view.kind !== "product") {
      return view.food.name;
    }
    const size = view.product.package_size;
    return formatProductName(pattern, { name: view.food.name, amount: size === null ? null : formatAmount(size, view.food.measure, locale), brand: view.product.brand });
  };
  return (id) => {
    const view = foods.data?.find((each) => each.food.id === id);
    return view === undefined ? "…" : nameOf(view);
  };
}
