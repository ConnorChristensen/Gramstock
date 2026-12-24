// How a product is shown where it stands for one thing you buy (B19): as the pattern the person chose.
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { DEFAULT_PRODUCT_NAME_FORMAT, formatProductName } from "@gramstock/shared/product-name";
import { useStockApi } from "./api.tsx";
import { formatAmount } from "./format.ts";
import type { Product } from "./stock-model.ts";

/** "500 g · Meadowfold": the parts shown beside a name where there is room for them apart. */
export function productMeta(product: Product, locale: string): string {
  return [product.size === null ? null : formatAmount(product.size, product.measure, locale), product.brand].filter((part) => part !== null).join(" · ");
}

export function productName(pattern: string, product: Product, locale: string): string {
  return formatProductName(pattern, { name: product.name, amount: product.size === null ? null : formatAmount(product.size, product.measure, locale), brand: product.brand });
}

/** `productName` with the person's own pattern. The default stands in until it has been read. */
export function useProductName(locale: string): (product: Product) => string {
  const api = useStockApi();
  const settings = useQuery(api.catalog.personSettings.queryOptions());
  const pattern = settings.data?.product_name_format ?? DEFAULT_PRODUCT_NAME_FORMAT;
  return useCallback((product: Product) => productName(pattern, product, locale), [pattern, locale]);
}
