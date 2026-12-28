"use client";
// What was scanned in during the last hour, from any device (D16), as a part of the scan screen. The live stream refetches it on every
// change (J8); the clock refetches it too, so "2 min ago" moves on and old lines drop off. A package can be taken back with Undo, and
// an unknown barcode handed to the screen to be added as a food (D3).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { MovementId, newId, type FoodId, type PackageId } from "@gramstock/shared/ids";
import type { RecentScanWire } from "@gramstock/stock-contract/wire";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useStockApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { formatDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { useProductName } from "./product-name.ts";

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
  const line = scan.date_type === "use_by" ? t("date_use_by", { date }) : scan.date_type === "best_before" ? t("date_best_before", { date }) : date;
  // C11: a date worked out from a shelf life says so.
  return scan.package.date_origin === "default" ? t("date_estimated", { date: line }) : line;
}

export function RecentScanList(props: { readonly t: StockMessages; readonly locale: Locale; readonly onAddFood: (barcode: string) => void }) {
  const { t, locale } = props;
  const api = useStockApi();
  const queryClient = useQueryClient();
  const recent = useQuery(api.stock.recentScans.queryOptions({ refetchInterval: REFRESH_MILLISECONDS }));
  const items = recent.data?.items ?? [];
  const productIds = [...new Set(items.flatMap((item) => (item.kind === "package" ? [item.package.product_id] : [])))].sort();
  const foods = useQuery(api.catalog.getFoods.queryOptions({ input: { ids: productIds }, enabled: productIds.length > 0, placeholderData: (before) => before }));
  const nameOf = useProductName(locale);
  const products = new Map<FoodId, { readonly name: string; readonly measure: "g" | "ml"; readonly brand: string | null }>();
  for (const view of foods.data ?? []) {
    if (view.kind === "product") {
      const { name, measure } = view.food;
      products.set(view.food.id, { name, measure, brand: view.product.brand });
    }
  }
  // B19: a line is about one package, so it shows that package's size, which it keeps whatever the product's size becomes (B3).
  const nameOfPackage = (scan: PackageScan): string => {
    const product = products.get(scan.package.product_id);
    return product === undefined ? "" : nameOf({ ...product, size: scan.package.size });
  };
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
    <section aria-labelledby="recent-heading" className="flex flex-col gap-2">
      <h2 id="recent-heading" className="font-semibold">{t("recent_title")}</h2>
      <p className="text-sm text-muted-foreground">{t("recent_hint")}</p>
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
          <p aria-live="polite" className="text-sm font-medium">{t("recent_count", { count: added })}</p>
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
                      <span id={nameId} className="font-medium">{item.kind === "package" ? nameOfPackage(item) : t("recent_unknown", { barcode: item.barcode })}</span>
                      <span className="text-sm text-muted-foreground">{item.kind === "package" ? dateLine(t, item, locale) : t("recent_not_in_stock")}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">{age(t, item.kind === "package" ? item.added_at : item.scanned_at, recent.data.now)}</span>
                    {item.kind === "unknown" ? (
                      <Button type="button" variant="outline" className="h-11" aria-haspopup="dialog" aria-describedby={nameId} onClick={() => { props.onAddFood(item.barcode); }}>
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
    </section>
  );
}
