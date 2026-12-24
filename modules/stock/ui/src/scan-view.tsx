"use client";
// The scan screen (D1, D2, D5, D8, D9): the camera, and what a scan does in the mode chosen. **Scan in** (unpacking mode) stays on
// the camera: a known barcode opens a small entry for the printed date (and the amount, for a loose product) under the picture,
// and one tap on Add puts the package in and the camera reads the next. **Scan out** takes out the package deductions would draw
// from next and **Bin** does the same, recorded as thrown away. **Open** opens a sealed package. An unknown barcode can be given to a product the household has,
// or opens the food form with it filled in (D3). A typed barcode does the same as a scanned one, which is also the way in when the camera can't be used (J9).
// An unknown barcode scanned in is noted, so the last hour's list (`recent-view.tsx`, D16) shows it on every device.
// The mode is the host's, shared by every screen, because it also decides what a scan from a phone scanner app does (D17): a screen
// sets it to scan in as it opens and to whatever is chosen on it. The host acts on those scans; this screen shows what they did, and
// asks for the date of the ones scanned in.
// Every action sends IDs the screen chose (ERD rule 6.8), kept for as long as the entry is open.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BarcodeMatchWire } from "@gramstock/catalog-contract/wire";
import { MovementId, newId, PackageId, UnknownScanId } from "@gramstock/shared/ids";
import type { ScanMode, ScanResult } from "@gramstock/shared/scanner";
import { StockError } from "@gramstock/stock-contract/errors";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { AddBarcodeDialog } from "./add-barcode.tsx";
import { useStockApi } from "./api.tsx";
import { parseAmount, parseDateText } from "./add-form.ts";
import { BarcodeCamera } from "./barcode-camera.tsx";
import { errorMessage, refusalMessage } from "./errors.ts";
import { Field, type Status } from "./field.tsx";
import { formatAmount, formatDate } from "./format.ts";
import { stockMessages, type Locale } from "./messages.ts";
import { ModeButtons, useScanner } from "./scan-mode.tsx";
import { isNewScan, packageToOpen, readTypedBarcode, type LastScan } from "./scan-model.ts";

type Mode = ScanMode;
/** How many lines of what was scanned stay on screen. */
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

/** A known barcode waiting for its date (and amount): the package IDs are chosen once, so Add pressed twice adds once. */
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
    await Promise.all([queryClient.invalidateQueries({ queryKey: api.stock.listPackages.key() }), queryClient.invalidateQueries({ queryKey: api.stock.expiryList.key() })]);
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
          say("problem", t("scan_unknown", { barcode: code }), { barcode: code, mode });
          if (mode === "in") {
            await recordUnknown({ id: newId(UnknownScanId), barcode: code });
          }
          return;
        }
        if (match.product.kind !== "product") {
          return;
        }
        const name = match.product.food.name;
        const measure = match.product.food.measure;
        if (mode === "in") {
          const count = match.barcode.packages_per_scan;
          setEntry({ match, ids: Array.from({ length: count }, () => newId(PackageId)) });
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
    [api, locale, mode, openPackage, queryClient, recordUnknown, refresh, say, scanOut, t],
  );

  // The oldest scan-in from a phone that still needs its date; an entry opened here goes first.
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
        const line = phoneLine(t, locale, result);
        say(line.tone, t("scan_phone", { barcode: result.barcode, text: line.text }), result.outcome.kind === "unknown" ? { barcode: result.barcode, mode: result.mode } : null);
      }
    }
  }, [results, locale, say, t]);

  const { initialBarcode } = props;
  const opened = useRef(false);
  useEffect(() => {
    if (initialBarcode === undefined || opened.current) {
      return;
    }
    opened.current = true;
    // Out of the address, so reloading the page doesn't open the entry again.
    window.history.replaceState(null, "", window.location.pathname);
    void handleCode(initialBarcode);
  }, [initialBarcode, handleCode]);

  const onCameraCode = (code: string) => {
    const now = Date.now();
    if (!isNewScan(last.current, code, now)) {
      return;
    }
    last.current = { code, at: now };
    void handleCode(code);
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
    <section className="mx-auto flex w-full max-w-xl flex-col gap-4 p-2 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("scan_title")}</h1>
        <Button asChild variant="outline" className="h-11">
          <a href="/scan/recent">{t("scan_recent")}</a>
        </Button>
      </div>
      <ModeButtons t={t} mode={mode} onChoose={chooseMode} />
      <p className="text-sm text-muted-foreground">{t(`scan_hint_${mode}`)}</p>
      {unreachable ? <p role="alert" className="text-sm text-destructive">{t("scan_phone_unreachable")}</p> : null}
      <BarcodeCamera t={t} wasmUrl={wasmUrl} paused={entry !== null || waiting !== undefined || adding !== null} onCode={onCameraCode} />
      {entry === null ? null : (
        <EntryForm
          key={entry.ids[0]}
          entry={entry}
          locale={locale}
          order={order}
          ready={settings.data !== undefined}
          t={t}
          onDone={async (count) => {
            await refresh();
            say("done", t("scan_added", { count, name: entry.match.product.food.name }));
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
          onDone={async (count) => {
            await refresh();
            say("done", t("scan_added", { count, name: waitingEntry.match.product.food.name }));
            await dismiss(waiting.id);
          }}
          onSkip={() => { void dismiss(waiting.id); }}
          send={(input) => scanIn.mutateAsync({ barcode: waiting.barcode, ids: [...waiting.ids], ...input })}
        />
      )}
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
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">{t("scan_log_title")}</h2>
        {log.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("scan_log_empty")}</p>
        ) : (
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
        )}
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

/** What the host did with a scan from a phone, as a line of the log. */
function phoneLine(t: ReturnType<typeof stockMessages>, locale: Locale, result: ScanResult): { tone: LogLine["tone"]; text: string } {
  const { outcome, barcode } = result;
  switch (outcome.kind) {
    case "waiting":
      return { tone: "done", text: t("scan_phone_waiting", { name: outcome.name }) };
    case "taken_out":
      return { tone: "done", text: t(outcome.binned ? "scan_binned_out" : "scan_taken_out", { name: outcome.name, amount: formatAmount(outcome.remaining, outcome.measure, locale) }) };
    case "opened":
      return { tone: "done", text: t("scan_opened", { name: outcome.name }) };
    case "nothing_to_open":
      return { tone: "problem", text: t("scan_nothing_to_open", { name: outcome.name }) };
    case "unknown":
      return { tone: "problem", text: t("scan_unknown", { barcode }) };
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
  readonly onDone: (count: number) => Promise<void>;
  readonly onSkip: () => void;
}

/** The date printed on the package, and the amount for a loose product, for the barcode just scanned (D1, C6). */
function EntryForm(props: EntryProps) {
  const { t, locale, order, entry } = props;
  const product = entry.match.product;
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (product.kind !== "product") {
    return null;
  }
  const needsAmount = product.product.loose || product.product.package_size === null;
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
    if (!props.ready || !amountResult.ok || !dateResult.ok) {
      return;
    }
    setPending(true);
    try {
      const added = await props.send({ amount: amountResult.value, date: dateResult.value });
      await props.onDone(added.length);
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
      <p className="font-medium">{product.food.name}</p>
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
      <Field label={t("add_date_label")} hint={t("add_date_hint", { format: t(`date_format_${order}`), example: t(`date_example_${order}`) })} status={dateStatus}>
        <Input inputMode="numeric" value={date} autoFocus={!needsAmount} onChange={(event) => { setDate(event.target.value); }} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.onSkip}>{t("scan_entry_skip")}</Button>
        <Button type="submit" className="h-11 px-4" disabled={pending || !props.ready || !dateResult.ok}>{t("scan_entry_add")}</Button>
      </div>
    </form>
  );
}
