// B15 on the form: whether what is typed would make a product there is already. The catalog holds the rule; this asks it, for the
// food itself and for the products on the cards around it, a moment after the typing stops. The softer warning about similar
// names leaves out the packaged products that are plainly another one.
import { useEffect, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import type { FindSameProductInput } from "@gramstock/catalog-contract/inputs";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { FoodId } from "@gramstock/shared/ids";
import type { CatalogApi } from "./api.tsx";

export type Wanted = FindSameProductInput & { readonly id: FoodId };

export function useSameProducts(api: CatalogApi, wanted: readonly Wanted[]): { readonly found: ReadonlyMap<FoodId, FoodViewWire>; readonly checking: boolean } {
  const text = JSON.stringify(wanted);
  const [asked, setAsked] = useState({ text, wanted });
  useEffect(() => {
    if (asked.text === text) {
      return;
    }
    const timer = setTimeout(() => { setAsked({ text, wanted }); }, 300);
    return () => { clearTimeout(timer); };
  }, [asked.text, text, wanted]);
  const answers = useQueries({ queries: asked.wanted.map((input) => api.catalog.findSameProduct.queryOptions({ input })) });
  const found = new Map<FoodId, FoodViewWire>();
  asked.wanted.forEach((input, index) => {
    const view = answers[index]?.data;
    if (view !== undefined && view !== null) {
      found.set(input.id, view);
    }
  });
  return { found, checking: asked.text !== text || answers.some((answer) => answer.isPending) };
}

const plain = (value: string | null): string => (value ?? "").trim().replace(/\s+/gu, " ").toLowerCase();

/**
 * Whether a food that looks like the packaged product being typed is plainly another one, which is normal and not warned about
 * (B3): another brand, or once the size is typed, another size.
 */
export function isOtherPackage(match: FoodViewWire, brand: string, size: number | null, measure: string): boolean {
  if (match.kind !== "product" || match.product.loose) {
    return false;
  }
  const brands = plain(brand) !== plain(match.product.brand);
  if (brands && plain(brand) !== "" && plain(match.product.brand) !== "") {
    return true;
  }
  return size !== null && match.product.package_size !== null && (brands || size !== match.product.package_size || measure !== match.food.measure);
}
