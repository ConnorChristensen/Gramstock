// Which refusals of a scan-in mean a person has to type something first (D1). A scan-in is tried with nothing typed, by the scan
// screen for its camera and by the host for a phone scanner: it goes through unless the refusal is one of these.
import type { StockError } from "./errors.ts";

/** True if the scan-in needs the date from the package (no default to work one out from) or the amount (a loose product). */
export function needsTyping(code: StockError["code"]): boolean {
  return code === "date_required" || code === "amount_required";
}
