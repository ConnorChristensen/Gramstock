"use client";
// The scan screen (D1, D2, D5, D8, D9, D16): the camera, and what a scan does in the mode chosen. **Scan in** (unpacking mode) stays on
// the camera: a known barcode is added at once. Only when something has to be typed, the date of a food with no default or the
// amount of a loose product, does it open a small entry under the picture, where Add puts the package in. **Scan out** takes out the package deductions would draw
// from next and **Bin** does the same, recorded as thrown away. **Open** opens a sealed package. An unknown barcode can be given to a product the household has,
// or opens the food form with it filled in (D3). A typed barcode does the same as a scanned one, which is also the way in when the camera can't be used (J9).
// What was scanned in, here or on any other device, is the last hour's list (`recent-scan-list.tsx`, D16), so an unknown barcode
// scanned in is noted for it. The screen's own log holds only what that list doesn't: the other modes and what went wrong.
// The mode is the host's, shared by every screen, because it also decides what a scan from a phone scanner app does (D17): a screen
// sets it to scan in as it opens and to whatever is chosen on it. The host acts on those scans; this screen shows what they did, and
// asks for what the ones scanned in are missing.
// Every action sends IDs the screen chose (ERD rule 6.8), kept for as long as the entry is open.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BarcodeMatchWire } from "@gramstock/catalog-contract/wire";
import { MovementId, newId, PackageId, UnknownScanId } from "@gramstock/shared/ids";
import type { ScanMode, ScanResult } from "@gramstock/shared/scanner";
import { StockError } from "@gramstock/stock-contract/errors";
import { needsTyping } from "@gramstock/stock-contract/needs-typing";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { AddBarcodeDialog } from "./add-barcode.tsx";
import { useStockApi } from "./api.tsx";
import { parseAmount, parseDateText } from "./add-form.ts";
import { BarcodeCamera } from "./barcode-camera.tsx";
import { errorMessage, refusalMessage, stockErrorOf } from "./errors.ts";
import { Field, type Status } from "./field.tsx";
import { formatAmount, formatDate } from "./format.ts";
import { stockMessages, type Locale } from "./messages.ts";
import { useProductName } from "./product-name.ts";
import type { Product } from "./stock-model.ts";
import { RecentScanList } from "./recent-scan-list.tsx";
import { ModeButtons, useScanner } from "./scan-mode.tsx";
import { cameraRead, packageToOpen, readTypedBarcode, type LastScan } from "./scan-model.ts";

type Mode = ScanMode;
/** How many lines of the screen's own log stay on screen. */
const LOG_LINES = 8;

interface LogLine {
  readonly key: number;
  readonly tone: "done" | "problem";
  readonly text: string;
  /** For an unknown barcode: what to add, and the mode it was scanned in. */
  readonly unknown: Unknown | null;
}

interface Unknown {
  readonly barcode: string;
  readonly mode: Mode;
}

/** A known barcode waiting for its date or amount: the package IDs are chosen once, so Add pressed twice adds once. */
interface Entry {
  readonly match: BarcodeMatchWire;
  readonly ids: readonly PackageId[];
}

/** A short beep when a scan was taken (D2). Not every browser lets a page make sound, and a missing beep is not an error. */
function beep(): void {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    oscillator.frequency.value = 880;
    oscillator.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.08);
    oscillator.onended = () => {
      void context.close();
    };
  } catch {
    // no sound available
  }
}

export interface ScanViewProps {
  readonly locale: Locale;
  /** Where the shell serves zxing's reader `.wasm` (used only where the browser can't read barcodes itself). */
  readonly wasmUrl: string;
  /** A barcode to scan in as the screen opens: the food form returns here with the one it just saved (D3). */
  readonly initialBarcode?: string | undefined;
}

export function ScanView(props: ScanViewProps) {
  const { locale, wasmUrl } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const settings = useQuery(api.stock.householdSettings.queryOptions());
  const order = settings.data?.printed_date_order ?? "dmy";
  const { mode, chooseMode: sendMode, state: phone, unreachable, dismiss } = useScanner();
  useEffect(() => {
    sendMode("in");
  }, [sendMode]);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [log, setLog] = useState<readonly LogLine[]>([]);
  const [typed, setTyped] = useState("");
  const [typedInvalid, setTypedInvalid] = useState(false);
  const [adding, setAdding] = useState<Unknown | null>(null);
  const lineKey = useRef(0);
  const last = useRef<LastScan | null>(null);
  const nameOf = useProductName(locale);
  // A code that arrives while another is being handled is dropped: one product at a time.
  const handling = useRef(false);

  const scanIn = useMutation(api.stock.scanIn.mutationOptions());
  const scanOut = useMutation(api.stock.scanOut.mutationOptions());
  const openPackage = useMutation(api.stock.openPackage.mutationOptions());
  const { mutateAsync: recordUnknown } = useMutation(api.stock.recordUnknownScan.mutationOptions());

  const say = useCallback((tone: LogLine["tone"], text: string, unknown: Unknown | null = null) => {
    lineKey.current += 1;
    const line: LogLine = { key: lineKey.current, tone, text, unknown };
    setLog((lines) => [line, ...lines].slice(0, LOG_LINES));
  }, []);
  const refresh = useCallback(async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: api.stock.listPackages.key() }), queryClient.invalidateQueries({ queryKey: api.stock.expiryList.key() }), queryClient.invalidateQueries({ queryKey: api.stock.recentScans.key() })]);
  }, [api, queryClient]);

  const handleCode = useCallback(
    async (code: string) => {
      if (handling.current) {
        return;
      }
      handling.current = true;
      try {
        const match = await queryClient.query(api.catalog.findByBarcode.queryOptions({ input: { barcode: code }, staleTime: 0 }));
        beep();
        if (match === null) {
          if (mode === "in") {
            await recordUnknown({ id: newId(UnknownScanId), barcode: code });
            await refresh();
          } else {
            say("problem", t("scan_unknown", { barcode: code }), { barcode: code, mode });
          }
          return;
        }
        if (match.product.kind !== "product") {
          return;
        }
        const { brand, package_size: packageSize } = match.product.product;
        const size = match.barcode.amount ?? packageSize;
        const name = nameOf({ name: match.product.food.name, measure: match.product.food.measure, brand, size });
        const measure = match.product.food.measure;
        if (mode === "in") {
          const ids = Array.from({ length: match.barcode.packages_per_scan }, () => newId(PackageId));
          try {
            await scanIn.mutateAsync({ barcode: match.barcode.barcode, ids, amount: null, date: null });
          } catch (error) {
            const refusal = stockErrorOf(error);
            if (refusal === null || !needsTyping(refusal.code)) {
              throw error;
            }
            setEntry({ match, ids });
            return;
          }
          await refresh();
        } else if (mode === "out" || mode === "bin") {
          const binned = mode === "bin";
          const removed = await scanOut.mutateAsync({ movement_id: newId(MovementId), product_id: match.product.food.id, removed_as: binned ? "binned" : "used_up" });
          await refresh();
          say("done", t(binned ? "scan_binned_out" : "scan_taken_out", { name, amount: formatAmount(removed.remaining, measure, locale) }));
        } else {
          const packages = await queryClient.query(api.stock.listPackages.queryOptions({ input: { product_id: match.product.food.id }, staleTime: 0 }));
          const target = packageToOpen(packages);
          if (target === null) {
            say("problem", t("scan_nothing_to_open", { name }));
            return;
          }
          await openPackage.mutateAsync({ movement_id: newId(MovementId), package_id: target.id });
          await refresh();
          say("done", t("scan_opened", { name }));
        }
      } catch (error) {
        say("problem", t("scan_failed", { barcode: code, reason: errorMessage(t, error) }));
      } finally {
        handling.current = false;
      }
    },
    [api, locale, mode, nameOf, openPackage, queryClient, recordUnknown, refresh, say, scanIn, scanOut, t],
  );

  // The oldest scan-in from a phone that still needs its date or amount; an entry opened here goes first.
  const waiting = phone?.waiting[0];
  const waitingMatch = useQuery({ ...api.catalog.findByBarcode.queryOptions({ input: { barcode: waiting?.barcode ?? "" } }), enabled: waiting !== undefined });
  const waitingEntry: Entry | null = waiting === undefined || waitingMatch.data === undefined || waitingMatch.data === null ? null : { match: waitingMatch.data, ids: waiting.ids };

  // What phone scans did since the screen opened. Those from before are not repeated here.
  const shown = useRef<Set<string> | null>(null);
  const results = phone?.results;
  useEffect(() => {
    if (results === undefined) {
      return;
    }
    const seen = shown.current;
    shown.current = new Set(results.map((result) => result.id));
    if (seen === null) {
      return;
    }
    for (const result of results) {
      if (!seen.has(result.id)) {
        beep();
        if (result.outcome.kind === "added") {
          void refresh();
        }
        const line = phoneLine(t, locale, nameOf, result);
        if (line !== null) {
          say(line.tone, t("scan_phone", { barcode: result.barcode, text: line.text }), result.outcome.kind === "unknown" ? { barcode: result.barcode, mode: result.mode } : null);
        }
      }
    }
  }, [results, locale, nameOf, refresh, say, t]);

  const { initialBarcode } = props;
  const opened = useRef(false);
  useEffect(() => {
    if (initialBarcode === undefined || opened.current) {
      return;
    }
    opened.current = true;
    // Out of the address, so reloading the page doesn't open the entry again.
    window.history.replaceState(null, "", window.location.pathname);
    // The package is likely still in front of the camera: not a second scan.
    last.current = { code: initialBarcode, at: Date.now() };
    void handleCode(initialBarcode);
  }, [initialBarcode, handleCode]);

  const onCameraCode = (code: string) => {
    // A code read while another is being handled is not noted, so it is read again.
    if (handling.current) {
      return;
    }
    const read = cameraRead(last.current, code, Date.now());
    last.current = read.last;
    if (read.isNew) {
      void handleCode(code);
    }
  };
  const onTyped = () => {
    const read = readTypedBarcode(typed);
    setTypedInvalid(!read.ok);
    if (read.ok) {
      setTyped("");
      void handleCode(read.code);
    }
  };
  const chooseMode = (next: Mode) => {
    sendMode(next);
    setEntry(null);
    last.current = null;
  };

  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-4 p-2 sm:p-4 lg:max-w-6xl">
      <h1 className="text-xl font-semibold">{t("scan_title")}</h1>
      <div className="flex w-full max-w-xl flex-col gap-4">
        <ModeButtons t={t} mode={mode} onChoose={chooseMode} />
        <p className="text-sm text-muted-foreground">{t(`scan_hint_${mode}`)}</p>
        {unreachable ? <p role="alert" className="text-sm text-destructive">{t("scan_phone_unreachable")}</p> : null}
      </div>
      {/* Side by side on a desk: the camera, and beside it what was scanned. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <BarcodeCamera t={t} wasmUrl={wasmUrl} paused={entry !== null || waiting !== undefined || adding !== null} onCode={onCameraCode} />
          <form
            className="flex flex-col gap-1"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              onTyped();
            }}
          >
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("scan_typed_label")}
              <div className="flex gap-2">
                <Input inputMode="numeric" value={typed} disabled={entry !== null || waiting !== undefined} onChange={(event) => { setTyped(event.target.value); }} />
                <Button type="submit" variant="outline" className="h-11 px-4" disabled={entry !== null || waiting !== undefined}>{t("scan_typed_submit")}</Button>
              </div>
            </label>
            {typedInvalid ? <span role="alert" className="text-sm text-destructive">{t("scan_typed_invalid")}</span> : null}
          </form>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {entry === null ? null : (
            <EntryForm
              key={entry.ids[0]}
              entry={entry}
              locale={locale}
              order={order}
              ready={settings.data !== undefined}
              t={t}
              onDone={async () => {
                await refresh();
                setEntry(null);
                // The same product right after: the next package of it is a new scan.
                last.current = null;
              }}
              onSkip={() => { setEntry(null); }}
              send={(input) => scanIn.mutateAsync({ barcode: entry.match.barcode.barcode, ids: [...entry.ids], ...input })}
            />
          )}
          {entry !== null || waiting === undefined ? null : waitingEntry === null ? (
            // The barcode was taken off its product since it was scanned: nothing to add, only to skip.
            waitingMatch.data === null ? (
              <Button type="button" variant="outline" className="h-11" onClick={() => { void dismiss(waiting.id); }}>
                {t("scan_entry_skip")}
              </Button>
            ) : null
          ) : (
            <EntryForm
              key={waiting.id}
              entry={waitingEntry}
              locale={locale}
              order={order}
              ready={settings.data !== undefined}
              t={t}
              onDone={async () => {
                await refresh();
                await dismiss(waiting.id);
              }}
              onSkip={() => { void dismiss(waiting.id); }}
              send={(input) => scanIn.mutateAsync({ barcode: waiting.barcode, ids: [...waiting.ids], ...input })}
            />
          )}
          {log.length === 0 ? null : (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-medium">{t("scan_log_title")}</h2>
              <ul aria-live="polite" className="flex flex-col divide-y rounded-md border">
                {log.map((line) => (
                  <li key={line.key} className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm ${line.tone === "problem" ? "text-destructive" : ""}`}>
                    <span>{line.text}</span>
                    {line.unknown === null ? null : (
                      <Button type="button" variant="outline" className="h-11 text-foreground" aria-haspopup="dialog" onClick={() => { setAdding(line.unknown); }}>
                        {t("scan_unknown_add")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <RecentScanList t={t} locale={locale} onAddFood={(barcode) => { setAdding({ barcode, mode: "in" }); }} />
        </div>
      </div>
      {adding === null ? null : (
        <AddBarcodeDialog
          t={t}
          locale={locale}
          barcode={adding.barcode}
          // Only unpacking comes back here after saving, to type the date of what is in the person's hand.
          createHref={`/foods/new?barcode=${encodeURIComponent(adding.barcode)}${adding.mode === "in" ? "&back=scan" : ""}`}
          // The same code held up again is now a new scan.
          onAttached={() => { last.current = null; }}
          onClose={() => { setAdding(null); }}
        />
      )}
    </section>
  );
}

/** What the host did with a scan from a phone, as a line of the log; null for a scan-in, which the screen shows otherwise. */
function phoneLine(t: ReturnType<typeof stockMessages>, locale: Locale, nameOf: (product: Product) => string, result: ScanResult): { tone: LogLine["tone"]; text: string } | null {
  const { outcome, barcode } = result;
  switch (outcome.kind) {
    case "added":
      // It is on the last hour's list.
      return null;
    case "waiting":
      // What is missing is asked for on the screen.
      return null;
    case "taken_out":
      return { tone: "done", text: t(outcome.binned ? "scan_binned_out" : "scan_taken_out", { name: nameOf(outcome.product), amount: formatAmount(outcome.remaining, outcome.product.measure, locale) }) };
    case "opened":
      return { tone: "done", text: t("scan_opened", { name: nameOf(outcome.product) }) };
    case "nothing_to_open":
      return { tone: "problem", text: t("scan_nothing_to_open", { name: nameOf(outcome.product) }) };
    case "unknown":
      return result.mode === "in" ? null : { tone: "problem", text: t("scan_unknown", { barcode }) };
    case "not_a_product":
      return { tone: "problem", text: t("error_not_a_product") };
    case "refused": {
      const refusal = StockError.safeParse(outcome.error);
      return { tone: "problem", text: refusal.success ? refusalMessage(t, refusal.data) : t("error_other") };
    }
    case "failed":
      return { tone: "problem", text: t("error_other") };
  }
}

interface EntryProps {
  readonly entry: Entry;
  readonly locale: Locale;
  readonly order: "dmy" | "mdy";
  /** False until the household's date order was read: adding waits rather than reading digits in a guessed order (C6). */
  readonly ready: boolean;
  readonly t: ReturnType<typeof stockMessages>;
  readonly send: (input: { amount: number | null; date: string | null }) => Promise<readonly unknown[]>;
  readonly onDone: () => Promise<void>;
  readonly onSkip: () => void;
}

/** What a scan-in could not do without (D1): the date printed on the package (C6), or the amount of a loose product. */
function EntryForm(props: EntryProps) {
  const { t, locale, order, entry } = props;
  const product = entry.match.product;
  const nameOf = useProductName(locale);
  const api = useStockApi();
  const shelfLife = useQuery(api.stock.effectiveShelfLife.queryOptions({ input: { food_id: entry.match.product.food.id } }));
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (product.kind !== "product") {
    return null;
  }
  // A food that never expires has no date (C1), and one typed for it is refused. If the date type can't be read, the box is
  // shown and the host decides.
  const dateType = shelfLife.data !== undefined && "value" in shelfLife.data.date_type ? shelfLife.data.date_type.value : null;
  const dated = !shelfLife.isPending && dateType !== "none";
  // With no default shelf life for where the food goes, the date on the package is the only date there is.
  const usualFrozen = shelfLife.data !== undefined && "value" in shelfLife.data.usually_frozen && shelfLife.data.usually_frozen.value;
  const dateRequired = shelfLife.data !== undefined && !("value" in (usualFrozen ? shelfLife.data.frozen_days : shelfLife.data.sealed_days));
  // Adding waits until it is known whether there is a date to type.
  const ready = props.ready && !shelfLife.isPending;
  const scanned = entry.match.barcode.amount;
  const needsAmount = scanned === null && (product.product.loose || product.product.package_size === null);
  const amountResult = needsAmount ? parseAmount(amount) : ({ ok: true, value: null } as const);
  const dateResult = parseDateText(date, order);
  const dateStatus: Status | null = !dateResult.ok
    ? { text: t(`add_date_error_${dateResult.error}`), tone: dateResult.error === "wrong_length" ? "note" : "error" }
    : dateResult.value === null
      ? null
      : { text: t("add_date_read", { date: formatDate(dateResult.value, locale) }), tone: "note" };
  const unit = product.food.measure === "g" ? t("unit_g") : t("unit_ml");
  const send = async () => {
    setSubmitted(true);
    setFailure(null);
    if (!ready || !amountResult.ok || !dateResult.ok) {
      return;
    }
    setPending(true);
    try {
      await props.send({ amount: amountResult.value, date: dated ? dateResult.value : null });
      await props.onDone();
    } catch (error) {
      setFailure(errorMessage(t, error));
      setPending(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3 rounded-md border p-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p className="font-medium">{nameOf({ name: product.food.name, measure: product.food.measure, brand: product.product.brand, size: scanned ?? product.product.package_size })}</p>
      {entry.ids.length > 1 ? <p className="text-sm text-muted-foreground">{t("scan_entry_packages", { count: entry.ids.length })}</p> : null}
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      {needsAmount ? (
        <Field label={t("add_amount_label", { unit })} hint={t("add_amount_hint")} status={submitted && !amountResult.ok ? { text: t("add_amount_invalid"), tone: "error" } : null}>
          <Input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); }} />
        </Field>
      ) : null}
      {dated ? (
        <Field label={t("add_date_label")} required={dateRequired} hint={t(dateRequired ? "add_date_hint_required" : "add_date_hint", { format: t(`date_format_${order}`), example: t(`date_example_${order}`) })} status={dateStatus}>
          <Input inputMode="numeric" aria-required={dateRequired} value={date} autoFocus={!needsAmount} onChange={(event) => { setDate(event.target.value); }} />
        </Field>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.onSkip}>{t("scan_entry_skip")}</Button>
        <Button type="submit" className="h-11 px-4" disabled={pending || !ready || !dateResult.ok}>{t("scan_entry_add")}</Button>
      </div>
    </form>
  );
}
