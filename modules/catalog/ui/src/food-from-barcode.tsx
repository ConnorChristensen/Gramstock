"use client";
// The form for a new food from a barcode the scan screen did not know (D3): asks `find` what a source knows about it, then opens the
// form with the answer. The form opens in every case: a source that is slow, down or doesn't know the barcode must not stop the
// household from adding the food by hand. The lookup is asked once per barcode on this screen (a refetch would not give another answer).
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { BarcodeLookup } from "@gramstock/shared/barcode-lookup";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { FoodForm } from "./food-form.tsx";
import { catalogMessages, type Locale } from "./messages.ts";

export function FoodFromBarcode(props: {
  locale: Locale;
  barcode: string;
  /** Asks the source, and answers `unavailable` (never throws) when it can't. The web app provides it. */
  find: (barcode: string) => Promise<BarcodeLookup>;
  /** Called instead of the "saved" note when a new product was saved with this barcode, so the shell can go back to scanning it. */
  onBarcodeSaved?: (() => void) | undefined;
}) {
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  const lookup = useQuery({
    queryKey: ["lookup-barcode", props.barcode],
    queryFn: () => props.find(props.barcode),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (lookup.isPending) {
    return (
      <section className="mx-auto flex w-full max-w-xl flex-col gap-5 p-2 sm:p-4" role="status">
        <Alert>
          <AlertDescription>{t("lookup_waiting")}</AlertDescription>
        </Alert>
      </section>
    );
  }
  return <FoodForm locale={props.locale} initialBarcode={props.barcode} onBarcodeSaved={props.onBarcodeSaved} lookup={lookup.isError ? { status: "unavailable", reason: "network" } : lookup.data} />;
}
