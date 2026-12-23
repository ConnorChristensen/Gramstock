import { ScanView } from "@gramstock/stock-ui/scan-view";
import { requestLocale } from "../../locale.ts";

// The camera and the lookups all happen in the browser, so the page has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?barcode=` is a product just created from an unknown scan (D3): its entry opens, so the date is typed next. */
export default async function Page(props: { searchParams: Promise<{ barcode?: string | string[] }> }) {
  const { barcode } = await props.searchParams;
  return <ScanView locale={await requestLocale()} wasmUrl="/zxing-wasm/reader.wasm" initialBarcode={typeof barcode === "string" && barcode !== "" ? barcode : undefined} />;
}
