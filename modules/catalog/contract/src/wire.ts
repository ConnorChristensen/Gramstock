// How the catalog's records cross the HTTP API. The module and its storage hold an amount as whole
// thousandths; the API carries it as a JSON number in g or ml with at most 3 decimals (ERD section 9).
// Each wire schema below is the record's own schema with its amount fields replaced, so a field renamed
// in `records.ts` breaks this file at build time. The `…ToWire` functions are the only place thousandths
// become numbers.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { FoodId } from "@gramstock/shared/ids";
import type { BarcodeMatch, FoodView } from "./inputs.ts";
import { FoodRecord, ProductRecord } from "./records.ts";
import { BarcodeRecord } from "./records.ts";

export const ProductWire = ProductRecord.extend({ package_size: WireAmount.nullable() });
export type ProductWire = z.infer<typeof ProductWire>;

/** A food as the API returns it. */
export const FoodViewWire = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product"), food: FoodRecord, product: ProductWire }),
  z.object({ kind: z.literal("category"), food: FoodRecord }),
]);
export type FoodViewWire = z.infer<typeof FoodViewWire>;

export const BarcodeMatchWire = z.object({ barcode: BarcodeRecord, product: FoodViewWire });
export type BarcodeMatchWire = z.infer<typeof BarcodeMatchWire>;

/** A category above a food and how many steps up it is (the output of `ancestors`). */
export const AncestorWire = z.object({ category: FoodId, distance: z.int().min(1) });
export type AncestorWire = z.infer<typeof AncestorWire>;

export function foodViewToWire(view: FoodView): FoodViewWire {
  if (view.kind === "category") {
    return view;
  }
  const { package_size: size, ...rest } = view.product;
  return { kind: "product", food: view.food, product: { ...rest, package_size: size === null ? null : toNumber(size) } };
}

export function barcodeMatchToWire(match: BarcodeMatch | null): BarcodeMatchWire | null {
  return match === null ? null : { barcode: match.barcode, product: foodViewToWire(match.product) };
}
