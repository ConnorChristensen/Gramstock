"use client";
// What was scanned in during the last hour, from any device (D16): the scan screen with a list in place of the camera, for a screen in
// the kitchen while others unpack with their phones. The live stream refetches it on every change (J8); the clock refetches it too, so
// "2 min ago" moves on and old lines drop off. The scan mode can be chosen here (D17), for someone scanning with a phone; opening
// the list leaves the mode as it is.
// A package can be taken back with Undo, and an unknown barcode added as a food (D3).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { MovementId, newId, type FoodId, type PackageId } from "@gramstock/shared/ids";
import type { RecentScanWire } from "@gramstock/stock-contract/wire";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { AddBarcodeDialog } from "./add-barcode.tsx";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { formatDate } from "./format.ts";
import { stockMessages, type Locale, type StockMessages } from "./messages.ts";
import { ModeButtons, useScanner } from "./scan-mode.tsx";
import { productName } from "./product-name.ts";

/** How often the ages are brought up to date. */
const REFRESH_MILLISECONDS = 30_000;

type PackageScan = Extract<RecentScanWire, { kind: "package" }>;

function age(t: StockMessages, at: string, now: string): string {
  const minutes = Math.floor((Date.parse(now) - Date.parse(at)) / 60_000);
  return minutes < 1 ? t("recent_just_now") : t("recent_minutes", { minutes });
}

function dateLine(t: StockMessages, scan: PackageScan, locale: Locale): string | null {
  if (scan.package.date === null) {
    return scan.date_type === "none" ? t("never_expires") : null;
  }
  const date = formatDate(scan.package.date, locale);
  if (scan.date_type === "use_by") {
    return t("date_use_by", { date });
  }
  return scan.date_type === "best_before" ? t("date_best_before", { date }) : date;
}

export function RecentView(props: { readonly locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => stockMessages(locale), [locale]);
  const api = useStockApi();
  const queryClient = useQueryClient();
  const scanner = useScanner();
  const waiting = scanner.state?.waiting.length ?? 0;
  const recent = useQuery(api.stock.recentScans.queryOptions({ refetchInterval: REFRESH_MILLISECONDS }));
  const items = recent.data?.items ?? [];
  const productIds = [...new Set(items.flatMap((item) => (item.kind === "package" ? [item.package.product_id] : [])))].sort();
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids: productIds }, enabled: productIds.length > 0, placeholderData: (before) => before }));
  const names = new Map<FoodId, string>();
  for (const view of foods.data ?? []) {
    if (view.kind === "product") {
      const { name, measure } = view.food;
      names.set(view.food.id, productName({ name, measure, brand: view.product.brand, size: view.product.package_size }, locale));
    }
  }
  const [adding, setAdding] = useState<string | null>(null);
  // One movement ID per package, so pressing Undo again after a lost answer is the same action (ERD rule 6.8).
  const movements = useRef(new Map<PackageId, MovementId>());
  const undo = useMutation(
    api.stock.undoAdd.mutationOptions({
      onSettled: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: api.stock.recentScans.key() }),
          queryClient.invalidateQueries({ queryKey: api.stock.listPackages.key() }),
          queryClient.invalidateQueries({ queryKey: api.stock.expiryList.key() }),
        ]);
      },
    }),
  );
  const takeBack = (id: PackageId) => {
    const movement = movements.current.get(id) ?? newId(MovementId);
    movements.current.set(id, movement);
    undo.mutate({ movement_id: movement, package_id: id });
  };
  const failed = recent.isError || foods.isError;
  const loading = recent.data === undefined || (productIds.length > 0 && foods.data === undefined);
  const added = items.filter((item) => item.kind === "package").length;

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-2 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
          <h1 className="text-xl font-semibold">{t("recent_title")}</h1>
          <p className="text-sm text-muted-foreground">{t("recent_hint")}</p>
        </div>
        <Button asChild variant="outline" className="h-11">
          <a href="/scan">{t("recent_scan_here")}</a>
        </Button>
      </div>
      <ModeButtons t={t} mode={scanner.mode} onChoose={scanner.chooseMode} />
      {scanner.unreachable ? <p role="alert" className="text-sm text-destructive">{t("scan_phone_unreachable")}</p> : null}
      {waiting === 0 ? null : (
        <p role="status" className="text-sm">
          <a href="/scan" className="underline">{t("recent_waiting", { count: waiting })}</a>
        </p>
      )}
      {undo.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(t, undo.error)}</AlertDescription>
        </Alert>
      ) : null}
      {failed ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col items-start gap-2">
            <p className="font-medium">{t("load_failed")}</p>
            <p>{t("load_failed_body")}</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => { void queryClient.invalidateQueries(); }}>{t("retry")}</Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {loading ? (
        failed ? null : <p className="text-muted-foreground">{t("loading")}</p>
      ) : (
        <>
          <p aria-live="polite" className="text-lg font-medium">{t("recent_count", { count: added })}</p>
          {items.length === 0 ? (
            <p className="text-muted-foreground">{t("recent_empty")}</p>
          ) : (
            <ul className="flex flex-col divide-y overflow-hidden rounded-xl border">
              {items.map((item) => {
                const key = item.kind === "package" ? item.package.id : item.id;
                const nameId = `recent-${key}`;
                return (
                  <li key={key} className="flex flex-wrap items-center gap-3 px-4 py-3 first:bg-muted">
                    <div className="flex min-w-0 flex-1 basis-48 flex-col">
                      <span id={nameId} className="font-medium">{item.kind === "package" ? (names.get(item.package.product_id) ?? "") : t("recent_unknown", { barcode: item.barcode })}</span>
                      <span className="text-sm text-muted-foreground">{item.kind === "package" ? dateLine(t, item, locale) : t("recent_not_in_stock")}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">{age(t, item.kind === "package" ? item.added_at : item.scanned_at, recent.data.now)}</span>
                    {item.kind === "unknown" ? (
                      <Button type="button" variant="outline" className="h-11" aria-haspopup="dialog" aria-describedby={nameId} onClick={() => { setAdding(item.barcode); }}>
                        {t("scan_unknown_add")}
                      </Button>
                    ) : item.can_undo ? (
                      <Button type="button" variant="ghost" className="h-11" aria-describedby={nameId} disabled={undo.isPending} onClick={() => { takeBack(item.package.id); }}>
                        {t("recent_undo")}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {adding === null ? null : (
        <AddBarcodeDialog
          t={t}
          locale={locale}
          barcode={adding}
          // Saving a new product goes to the scan screen with its entry open: what was unknown was being scanned in (D3).
          createHref={`/foods/new?barcode=${encodeURIComponent(adding)}&back=scan`}
          onAttached={() => {}}
          onClose={() => { setAdding(null); }}
        />
      )}
    </section>
  );
}
