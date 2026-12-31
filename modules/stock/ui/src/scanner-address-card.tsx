"use client";
// The household settings' card for the scanner address (D17): the address a scanner app on a phone sends its scans to,
// which has a secret key in it. It is shown when it is made and not again. Only an organiser sees the card.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { copyText } from "@gramstock/ui/lib/copy";
import { useStockApi } from "./api.tsx";
import { stockMessages, type Locale } from "./messages.ts";

const KEY = ["scanner", "address"] as const;

export function ScannerAddressCard(props: { locale: Locale }) {
  const t = useMemo(() => stockMessages(props.locale), [props.locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: KEY, queryFn: api.scanner.address });
  const box = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const make = useMutation({ mutationFn: api.scanner.newAddress, onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }) });
  if (current.data?.can_change !== true) {
    return null;
  }
  const { created_at } = current.data;
  const address = make.data;
  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4" aria-label={t("scanner_address_title")}>
      <h2 className="font-medium">{t("scanner_address_title")}</h2>
      <p className="text-sm text-muted-foreground">{t("scanner_address_hint")}</p>
      {address === undefined ? (
        <p className="text-sm">{created_at === null ? t("scanner_address_none") : t("scanner_address_made", { date: new Date(created_at) })}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input ref={box} readOnly dir="ltr" className="h-11 min-w-40 flex-1" aria-label={t("scanner_address_title")} value={address} onFocus={(event) => { event.target.select(); }} />
            <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void copyText(address, box.current).then((done) => { setCopied(done ? address : null); }); }}>
              {t(copied === address ? "scanner_address_copied" : "scanner_address_copy")}
            </Button>
          </div>
          <p role="status" className="text-sm text-muted-foreground">{t("scanner_address_once")}</p>
        </>
      )}
      {make.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{t("error_other")}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="button" variant="outline" className="h-11 w-fit px-4" disabled={make.isPending} onClick={() => { make.mutate(); }}>
        {t(created_at === null ? "scanner_address_make" : "scanner_address_replace")}
      </Button>
    </section>
  );
}
