// Asks the host what Open Food Facts knows about a barcode (D3). The answer is checked with the shared schema where it arrives
// (ERD section 11); anything else, or no answer, is "unavailable", so the form still opens.
import { BARCODE_LOOKUP_PATH, BarcodeLookup } from "@gramstock/shared/barcode-lookup";

export async function findBarcode(barcode: string): Promise<BarcodeLookup> {
  // While developing (`next dev`; Next replaces NODE_ENV when it builds, so a production build never asks), every lookup waits for a yes:
  // a bug that loops would otherwise hit Open Food Facts again and again and get this address blocked.
  if (process.env.NODE_ENV === "development" && !window.confirm(`Development: ask Open Food Facts (a real request from your IP address) about barcode ${barcode}?`)) {
    return { status: "unavailable", reason: "declined" };
  }
  try {
    const response = await fetch(`/api${BARCODE_LOOKUP_PATH}/${encodeURIComponent(barcode)}`);
    if (!response.ok) {
      return { status: "unavailable", reason: "source_error" };
    }
    const parsed = BarcodeLookup.safeParse(await response.json());
    return parsed.success ? parsed.data : { status: "unavailable", reason: "invalid_response" };
  } catch {
    return { status: "unavailable", reason: "network" };
  }
}
