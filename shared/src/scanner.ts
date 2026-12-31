// The phone scanner (D17): a scanner app on a phone posts barcodes to the host, which keeps one mode per household and acts on
// each scan once. The host and the scan screen share these shapes.
import { z } from "zod";
import { PackageId } from "./ids.ts";

export const SCANNER_PATH = "/scanner";

/** What a scan does: scan in (D1), scan out as used up (D8), open (D5), or scan out as binned (D9). */
export const ScanMode = z.enum(["in", "out", "open", "bin"]);
export type ScanMode = z.infer<typeof ScanMode>;

/** A barcode as the catalog stores it (B3): one word of 1 to 64 characters. */
export const ScannedBarcode = z.string().regex(/^\S{1,64}$/u);

export const SetScanMode = z.object({ mode: ScanMode });

/** What a scanner app sends. Binary Eye adds more fields (format, country, time), which are dropped. */
export const PhoneScan = z.object({ content: ScannedBarcode });

/** A scan-in that needs its date or amount typed on a scan screen (D1). The package ID is chosen once, so two screens can't both add it. */
export const WaitingScan = z.object({ id: z.string(), barcode: ScannedBarcode, package_id: PackageId });
export type WaitingScan = z.infer<typeof WaitingScan>;

/** The product a phone scan acted on, with what a screen needs to name it as its reader chose (B19). */
const ScannedProduct = z.object({ name: z.string(), measure: z.enum(["g", "ml"]), brand: z.string().nullable(), size: z.number().nullable() });

export const ScanOutcome = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("added"), product: ScannedProduct }),
  z.object({ kind: z.literal("waiting"), product: ScannedProduct }),
  z.object({ kind: z.literal("taken_out"), product: ScannedProduct, remaining: z.number(), binned: z.boolean() }),
  z.object({ kind: z.literal("opened"), product: ScannedProduct }),
  z.object({ kind: z.literal("nothing_to_open"), product: ScannedProduct }),
  z.object({ kind: z.literal("unknown") }),
  z.object({ kind: z.literal("not_a_product") }),
  /** A module refused: `error` is its code and typed parameters. */
  z.object({ kind: z.literal("refused"), error: z.unknown() }),
  z.object({ kind: z.literal("failed") }),
]);
export type ScanOutcome = z.infer<typeof ScanOutcome>;

export const ScanResult = z.object({ id: z.string(), barcode: ScannedBarcode, mode: ScanMode, outcome: ScanOutcome });
export type ScanResult = z.infer<typeof ScanResult>;

export const ScannerState = z.object({
  mode: ScanMode,
  /** Oldest first. */
  waiting: z.array(WaitingScan),
  /** The latest scans and what each did, oldest first. */
  results: z.array(ScanResult),
});
export type ScannerState = z.infer<typeof ScannerState>;

/** The household's scanner address, as a settings screen reads it: never the key. Only an organiser makes a new one. */
export const ScannerAddress = z.object({ can_change: z.boolean(), created_at: z.string().nullable() });
export type ScannerAddress = z.infer<typeof ScannerAddress>;

/** A key just made, the only time it is told. */
export const NewScannerKey = z.object({ key: z.string().min(1) });
