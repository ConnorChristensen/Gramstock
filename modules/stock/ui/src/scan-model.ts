// What the scan screen decides without a camera or a screen (D1, D2, D5, D8): which codes count as a new scan, what a typed barcode
// must look like, and which package an "open" scan opens. Pure functions, so they are tested without a browser.
import type { PackageWire } from "@gramstock/stock-contract/wire";

/** How long the same code seen again is taken as the same scan: the camera sees a barcode many times a second while it is held up. */
export const SAME_CODE_MS = 3000;

/** The last code the screen accepted and when. */
export interface LastScan {
  readonly code: string;
  readonly at: number;
}

/** Whether a code the camera just read is a new scan: another code always is, the same one only after `SAME_CODE_MS` (D2: one beep per product, not per frame). */
export function isNewScan(last: LastScan | null, code: string, now: number): boolean {
  return last === null || last.code !== code || now - last.at >= SAME_CODE_MS;
}

export type BarcodeText = { readonly ok: true; readonly code: string } | { readonly ok: false };

/** A typed barcode: spaces around it are dropped, and it must be one word of 1 to 64 characters, as the catalog stores it (B3). */
export function readTypedBarcode(text: string): BarcodeText {
  const code = text.trim();
  return /^\S{1,64}$/u.test(code) ? { ok: true, code } : { ok: false };
}

/**
 * D5: the package an "open" scan opens. `packages` come in the order deductions draw from them, so the first sealed one, not frozen
 * and not probably empty, is the one that would be used next once the open ones are gone. Null when every package is open, frozen or empty.
 */
export function packageToOpen(packages: readonly PackageWire[]): PackageWire | null {
  return packages.find((pack) => pack.removed_at === null && pack.opened_at === null && !pack.frozen && pack.remaining !== 0) ?? null;
}
