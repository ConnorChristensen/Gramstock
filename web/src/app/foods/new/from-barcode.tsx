"use client";
import { useRouter } from "next/navigation";
import { FoodFromBarcode } from "@gramstock/catalog-ui/food-from-barcode";
import type { Locale } from "@gramstock/stock-ui/messages";
import { findBarcode } from "../../../lookup/find-barcode.ts";

/** The new-food form for a barcode, with what Open Food Facts knows. A client component: the lookup is a function the server can't hand over. */
export function NewFoodFromBarcode(props: { locale: Locale; barcode: string; backToScan: boolean }) {
  const router = useRouter();
  const scanIn = () => { router.push(`/scan?barcode=${encodeURIComponent(props.barcode)}`); };
  return <FoodFromBarcode locale={props.locale} barcode={props.barcode} find={findBarcode} onBarcodeSaved={props.backToScan ? scanIn : undefined} />;
}
