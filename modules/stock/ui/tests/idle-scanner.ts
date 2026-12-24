// A phone scanner nothing is scanned with, for screens that don't use it.
import type { ScannerState } from "@gramstock/shared/scanner";
import type { ScannerApi } from "../src/api.tsx";

const state = (): Promise<ScannerState> => Promise.resolve({ mode: "in", waiting: [], results: [] });

export const idleScanner: ScannerApi = { state, setMode: state, dismiss: state };
