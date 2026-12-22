import { FoodForm } from "@gramstock/catalog-ui/food-form";
import { requestLocale } from "../../../locale.ts";

// The form reads what it needs in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?barcode=` fills the first barcode box: the scan screen sends an unknown barcode here (D3). */
export default async function Page(props: { searchParams: Promise<{ barcode?: string | string[] }> }) {
  const { barcode } = await props.searchParams;
  return <FoodForm locale={await requestLocale()} initialBarcode={typeof barcode === "string" ? barcode : undefined} />;
}
