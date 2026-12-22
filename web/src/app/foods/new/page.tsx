import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { requestLocale } from "../../../locale.ts";
import { NewFoodFromBarcode } from "./from-barcode.tsx";

// The form reads what it needs in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?barcode=` is an unknown barcode the scan screen sent here (D3): the form opens with it, and with what Open Food Facts knows. */
export default async function Page(props: { searchParams: Promise<{ barcode?: string | string[] }> }) {
  const { barcode } = await props.searchParams;
  const locale = await requestLocale();
  return typeof barcode === "string" && barcode.trim() !== "" ? <NewFoodFromBarcode locale={locale} barcode={barcode.trim()} /> : <FoodForm locale={locale} />;
}
