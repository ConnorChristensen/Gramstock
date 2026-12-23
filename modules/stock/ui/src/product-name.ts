// How a product is shown where it stands for one thing you buy (B19): its name, package size and brand, leaving out what it lacks.
// This is B19's default pattern; each person's own pattern arrives with sign-in.
import { formatAmount } from "./format.ts";
import type { Product } from "./stock-model.ts";

/** "500 g · Meadowfold": the parts shown beside a name where there is room for them apart. */
export function productMeta(product: Product, locale: string): string {
  return [product.size === null ? null : formatAmount(product.size, product.measure, locale), product.brand].filter((part) => part !== null).join(" · ");
}

export function productName(product: Product, locale: string): string {
  const size = product.size === null ? "" : ` - ${formatAmount(product.size, product.measure, locale)}`;
  const brand = product.brand === null ? "" : ` - (${product.brand})`;
  return `${product.name}${size}${brand}`;
}
