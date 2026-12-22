import { ScanView } from "@gramstock/stock-ui/scan-view";
import { requestLocale } from "../../locale.ts";

// The camera and the lookups all happen in the browser, so the page has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  return <ScanView locale={await requestLocale()} wasmUrl="/zxing-wasm/reader.wasm" />;
}
