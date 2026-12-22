// Asks the host what Open Food Facts knows about a barcode (D3). The answer is checked with the shared schema where it arrives
// (ERD section 11); anything else, or no answer, is "unavailable", so the form still opens.
import { BARCODE_LOOKUP_PATH, BarcodeLookup } from "@gramstock/shared/barcode-lookup";

export async function findBarcode(barcode: string): Promise<BarcodeLookup> {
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
