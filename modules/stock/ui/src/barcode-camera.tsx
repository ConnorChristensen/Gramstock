"use client";
// The camera for scanning barcodes (D1): shows what the back camera sees and reports each barcode it reads. It uses the browser's own
// `BarcodeDetector` where that reads the product formats, and the `barcode-detector` ponyfill (zxing-wasm) where it doesn't, which
// is every iPhone browser (docs/reuse.md). The ponyfill's `.wasm` file comes from the address the shell gives, never from a CDN.
// A camera needs a secure address (HTTPS, or localhost): on another one the component says so instead of asking for it (J9).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { StockMessages } from "./messages.ts";

/** The product barcode formats a household scans: EAN-13 and EAN-8 (most food), UPC-A and UPC-E (imports from North America). */
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"] as const;

/** How often the picture is read. A barcode is held still for a moment, so four reads a second is plenty and saves the battery. */
const READ_EVERY_MS = 250;

/** What the camera needs from a detector: the part of the browser's `BarcodeDetector` that is used. */
export interface Detector {
  detect(source: HTMLVideoElement): Promise<readonly { readonly rawValue: string }[]>;
}

/** Why the camera is not showing: the address is not secure, there is no camera, it was refused, or it failed to start. */
export type CameraProblem = "insecure" | "no_camera" | "denied" | "failed";

function isDetector(value: unknown): value is Detector {
  return typeof value === "object" && value !== null && "detect" in value && typeof value.detect === "function";
}

/** The browser's detector if it reads every format, else the ponyfill with its `.wasm` served from `wasmUrl`. */
export async function createDetector(wasmUrl: string): Promise<Detector> {
  const native: unknown = Reflect.get(globalThis, "BarcodeDetector");
  if (typeof native === "function") {
    const getFormats: unknown = Reflect.get(native, "getSupportedFormats");
    const supported: unknown = typeof getFormats === "function" ? await Reflect.apply(getFormats, native, []) : [];
    if (Array.isArray(supported) && FORMATS.every((format) => supported.includes(format))) {
      const made: unknown = Reflect.construct(native, [{ formats: [...FORMATS] }]);
      if (isDetector(made)) {
        return made;
      }
    }
  }
  const { BarcodeDetector, prepareZXingModule } = await import("barcode-detector/ponyfill");
  await prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) }, fireImmediately: true });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

/** Whether this page may use a camera at all: it needs a secure address, and a browser that offers one. */
export function cameraAvailable(): boolean {
  // `mediaDevices` is missing, not just refused, on an address that is not secure; the DOM types do not say so.
  if (!globalThis.isSecureContext || typeof navigator === "undefined") {
    return false;
  }
  const devices: unknown = Reflect.get(navigator, "mediaDevices");
  return devices !== undefined;
}

function problemOf(error: unknown): CameraProblem {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "denied";
    }
    if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
      return "no_camera";
    }
  }
  return "failed";
}

function subscribeNever(): () => void {
  return () => undefined;
}

export interface BarcodeCameraProps {
  readonly t: StockMessages;
  /** Where the shell serves zxing's reader `.wasm`. */
  readonly wasmUrl: string;
  /** While true, codes are not reported (the person is typing a date), but the picture stays up. */
  readonly paused: boolean;
  readonly onCode: (code: string) => void;
}

export function BarcodeCamera(props: BarcodeCameraProps) {
  const { t, wasmUrl } = props;
  const video = useRef<HTMLVideoElement>(null);
  // The server can't know; it assumes yes, and a browser without a camera says so once it has the page.
  const available = useSyncExternalStore(subscribeNever, cameraAvailable, () => true);
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  const [starting, setStarting] = useState(true);
  // The reading loop uses the latest callback and pause state without being restarted by them.
  const latest = useRef({ paused: props.paused, onCode: props.onCode });
  useEffect(() => {
    latest.current = { paused: props.paused, onCode: props.onCode };
  });

  useEffect(() => {
    if (!available) {
      return undefined;
    }
    let stopped = false;
    // A function, because the compiler cannot see that the cleanup changes `stopped` while an await is pending.
    const isStopped = (): boolean => stopped;
    const isPaused = (): boolean => latest.current.paused;
    const streams: MediaStream[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      try {
        streams.push(await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }));
      } catch (error) {
        if (!stopped) {
          setProblem(problemOf(error));
          setStarting(false);
        }
        return;
      }
      try {
        const detector = await createDetector(wasmUrl);
        const element = video.current;
        if (stopped || element === null) {
          return;
        }
        element.srcObject = streams[0] ?? null;
        await element.play();
        setStarting(false);
        const read = async () => {
          if (stopped) {
            return;
          }
          if (!isPaused() && element.readyState >= 2) {
            const found = await detector.detect(element).catch(() => []);
            const first = found[0];
            if (first !== undefined && !isStopped() && !isPaused()) {
              latest.current.onCode(first.rawValue);
            }
          }
          timer = setTimeout(() => { void read(); }, READ_EVERY_MS);
        };
        void read();
      } catch {
        if (!stopped) {
          setProblem("failed");
          setStarting(false);
        }
      }
    };
    void start();
    return () => {
      stopped = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      for (const stream of streams) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
      }
    };
  }, [wasmUrl, available]);

  const shown = problem ?? (available ? null : "insecure");
  if (shown !== null) {
    return (
      <p role="status" data-camera-problem={shown} className="rounded-md border border-dashed p-3 text-sm">
        {t(`camera_problem_${shown}`)}
      </p>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-md bg-black">
      <video ref={video} muted playsInline aria-label={t("camera_label")} className="aspect-video w-full object-cover" />
      {starting ? <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-white">{t("camera_starting")}</p> : null}
    </div>
  );
}
