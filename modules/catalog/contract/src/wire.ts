// How the catalog's records cross the HTTP API. The module and its storage hold an amount as whole
// thousandths; the API carries it as a JSON number in g or ml with at most 3 decimals (ERD section 9).
// Each wire schema below is the record's own schema with its amount fields replaced, so a field renamed
// in `records.ts` breaks this file at build time. The `…ToWire` functions are the only place thousandths
// become numbers.
import { z } from "zod";
import { toNumber, WireAmount } from "@gramstock/shared/amounts/shared";
import { FoodId } from "@gramstock/shared/ids";
import type { BarcodeMatch, DensityView, FoodView } from "./inputs.ts";
import { FoodRecord, ProductRecord } from "./records.ts";
import { BarcodeRecord } from "./records.ts";

export const ProductWire = ProductRecord.extend({ package_size: WireAmount.nullable() });
export type ProductWire = z.infer<typeof ProductWire>;

const FoodWire = FoodRecord.extend({ density_g_per_ml: z.number().positive().nullable() });

/** A food as the API returns it. */
export const FoodViewWire = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product"), food: FoodWire, product: ProductWire }),
  z.object({ kind: z.literal("category"), food: FoodWire }),
]);
export type FoodViewWire = z.infer<typeof FoodViewWire>;

export const BarcodeWire = BarcodeRecord.extend({ amount: WireAmount.nullable() });
export type BarcodeWire = z.infer<typeof BarcodeWire>;

export const BarcodeMatchWire = z.object({ barcode: BarcodeWire, product: FoodViewWire });
export type BarcodeMatchWire = z.infer<typeof BarcodeMatchWire>;

/** A category above a food and how many steps up it is (the output of `ancestors`). */
export const AncestorWire = z.object({ category: FoodId, distance: z.int().min(1) });
export type AncestorWire = z.infer<typeof AncestorWire>;

const densityNumber = z.number().positive();

export const DensityViewWire = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("own"), food_id: FoodId, density: densityNumber }),
  z.object({ kind: z.literal("inherited"), food_id: FoodId, density: densityNumber, from: FoodId }),
  z.object({ kind: z.literal("conflict"), food_id: FoodId, candidates: z.array(z.object({ category_id: FoodId, density: densityNumber })) }),
  z.object({ kind: z.literal("unset"), food_id: FoodId }),
]);
export type DensityViewWire = z.infer<typeof DensityViewWire>;

export function densityViewToWire(view: DensityView): DensityViewWire {
  switch (view.kind) {
    case "own":
    case "inherited":
      return { ...view, density: view.density / 1000 };
    case "conflict":
      return { ...view, candidates: view.candidates.map((candidate) => ({ ...candidate, density: candidate.density / 1000 })) };
    case "unset":
      return view;
  }
}

export function foodViewToWire(view: FoodView): FoodViewWire {
  const { density_g_per_ml: density } = view.food;
  const food = { ...view.food, density_g_per_ml: density === null ? null : density / 1000 };
  if (view.kind === "category") {
    return { kind: "category", food };
  }
  const { package_size: size, ...rest } = view.product;
  return { kind: "product", food, product: { ...rest, package_size: size === null ? null : toNumber(size) } };
}

export function barcodeToWire(barcode: BarcodeRecord): BarcodeWire {
  return { ...barcode, amount: barcode.amount === null ? null : toNumber(barcode.amount) };
}

export function barcodeMatchToWire(match: BarcodeMatch | null): BarcodeMatchWire | null {
  return match === null ? null : { barcode: barcodeToWire(match.barcode), product: foodViewToWire(match.product) };
}
