"use client";
// The scan mode (D17): one for the household, kept by the host, shown and chosen on the scan screen and on the last hour's list.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ScanMode, ScannerState } from "@gramstock/shared/scanner";
import { Button } from "@gramstock/ui/components/button";
import { useStockApi } from "./api.tsx";
import type { StockMessages } from "./messages.ts";

const MODES: readonly ScanMode[] = ["in", "out", "open", "bin"];
/** How often a screen asks the host for the mode and for phone scans (J8: within a few seconds). */
const SCANNER_POLL_MS = 1000;

/** The host's mode and phone scans, read again every second, and how to change them. Reading it sets nothing. */
export function useScanner() {
  const api = useStockApi();
  const queryClient = useQueryClient();
  const queryKey = ["scanner"];
  const scanner = useQuery({ queryKey, queryFn: () => api.scanner.state(), refetchInterval: SCANNER_POLL_MS });
  /** An answer to a change is newer than any read still on its way. */
  const take = async (state: ScannerState) => {
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, state);
  };
  const { mutate: chooseMode, ...change } = useMutation({ mutationFn: (mode: ScanMode) => api.scanner.setMode(mode), onSuccess: take });
  // What was just chosen here shows at once; otherwise the host's mode, which another screen may have changed.
  const mode: ScanMode = change.isPending ? change.variables : (scanner.data?.mode ?? change.variables ?? "in");
  return {
    mode,
    chooseMode,
    state: scanner.data,
    unreachable: scanner.isError || change.isError,
    dismiss: async (id: string) => {
      await take(await api.scanner.dismiss(id));
    },
  };
}

export function ModeButtons(props: { readonly t: StockMessages; readonly mode: ScanMode; readonly onChoose: (mode: ScanMode) => void }) {
  const { t, mode } = props;
  return (
    <div role="group" aria-label={t("scan_mode_label")} className="flex gap-2">
      {MODES.map((choice) => (
        <Button key={choice} type="button" className="h-11 flex-1" variant={mode === choice ? "default" : "outline"} aria-pressed={mode === choice} onClick={() => { props.onChoose(choice); }}>
          {t(`scan_mode_${choice}`)}
        </Button>
      ))}
    </div>
  );
}
