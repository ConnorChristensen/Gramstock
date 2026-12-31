// Asks the host what Open Food Facts knows about a barcode (D3). The answer is checked with the shared schema where it arrives
// (ERD section 11); anything else, or no answer, is "unavailable", so the form still opens.
import { BARCODE_LOOKUP_PATH, BarcodeLookup } from "@gramstock/shared/barcode-lookup";
import { signedFetch } from "../session.ts";

// What the dialog says (English only, as a household never sees it): why the call is wanted and what declining it costs, so the answer
// can be an informed one.
function confirmationText(barcode: string): string {
  return [
    `Development: ask Open Food Facts about barcode ${barcode}? This is a real request from your IP address.`,
    "Why: this barcode was opened in the new-food form, which is filled in from what Open Food Facts knows: name, brand, measure, package size and nutrition.",
    "If you cancel: nothing is sent, and you type those in yourself. The food is saved without Open Food Facts' categories, so they can't be used to suggest shelf lives. To be asked again, reload the page before saving.",
  ].join("\n\n");
}

export async function findBarcode(barcode: string): Promise<BarcodeLookup> {
  // While developing (`next dev`; Next replaces NODE_ENV when it builds, so a production build never asks), every lookup waits for a yes:
  // a bug that loops would otherwise hit Open Food Facts again and again and get this address blocked.
  if (process.env.NODE_ENV === "development" && !window.confirm(confirmationText(barcode))) {
    return { status: "unavailable", reason: "declined" };
  }
  try {
    const response = await signedFetch(`/api${BARCODE_LOOKUP_PATH}/${encodeURIComponent(barcode)}`);
    if (!response.ok) {
      return { status: "unavailable", reason: "source_error" };
    }
    const parsed = BarcodeLookup.safeParse(await response.json());
    return parsed.success ? parsed.data : { status: "unavailable", reason: "invalid_response" };
  } catch {
    return { status: "unavailable", reason: "network" };
  }
}
