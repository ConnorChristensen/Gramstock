// What the scan screen decides without a camera or a screen (D1, D2, D5, D8): which codes count as a new scan, what a typed barcode
// must look like, and which package an "open" scan opens. Pure functions, so they are tested without a browser.
export { packageToOpen } from "@gramstock/stock-contract/package-to-open";

/** How long the same code seen again is taken as the same scan: the camera sees a barcode many times a second while it is held up. */
export const SAME_CODE_MS = 3000;

/** The last code the camera read and when it last saw it. */
export interface LastScan {
  readonly code: string;
  readonly at: number;
}

/** Whether a code the camera just read is a new scan: another code always is, the same one only after `SAME_CODE_MS` out of sight (D2: a barcode held up is one scan). */
export function isNewScan(last: LastScan | null, code: string, now: number): boolean {
  return last === null || last.code !== code || now - last.at >= SAME_CODE_MS;
}

export type BarcodeText = { readonly ok: true; readonly code: string } | { readonly ok: false };

/** One read by the camera: whether it is a new scan, and what to remember. The time moves on with every read, not only new ones. */
export function cameraRead(last: LastScan | null, code: string, now: number): { readonly isNew: boolean; readonly last: LastScan } {
  return { isNew: isNewScan(last, code, now), last: { code, at: now } };
}

/** A typed barcode: spaces around it are dropped, and it must be one word of 1 to 64 characters, as the catalog stores it (B3). */
export function readTypedBarcode(text: string): BarcodeText {
  const code = text.trim();
  return /^\S{1,64}$/u.test(code) ? { ok: true, code } : { ok: false };
}
