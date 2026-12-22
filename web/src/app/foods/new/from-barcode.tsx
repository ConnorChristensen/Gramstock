"use client";
import { FoodFromBarcode } from "@gramstock/catalog-ui/food-from-barcode";
import type { Locale } from "@gramstock/stock-ui/messages";
import { findBarcode } from "../../../lookup/find-barcode.ts";

/** The new-food form for a barcode, with what Open Food Facts knows. A client component: the lookup is a function the server can't hand over. */
export function NewFoodFromBarcode(props: { locale: Locale; barcode: string }) {
  return <FoodFromBarcode locale={props.locale} barcode={props.barcode} find={findBarcode} />;
}
