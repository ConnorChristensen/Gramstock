"use client";
// An unknown barcode, from the scan screen (D3): go and create a product for it, or give it to a product the household already has that
// has none (B3: the screens hold a product to one). The panel sits at the end edge and fills a phone's screen.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ORPCError } from "@orpc/client";
import { ChevronDown } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { CatalogError } from "@gramstock/catalog-contract/errors";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { exactFirst, foldText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { useStockApi } from "./api.tsx";
import { formatAmount } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { useProductName } from "./product-name.ts";

interface Choice {
  readonly id: FoodId;
  readonly name: string;
  readonly measure: Measure;
  readonly loose: boolean;
  readonly size: number | null;
  /** It has a barcode already, so it can't be chosen. */
  readonly taken: boolean;
  /** Name, size and brand (B19), as listed and as shown in the box once chosen. */
  readonly label: string;
  readonly search: string;
}

export interface AddBarcodeProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly barcode: string;
  /** Where the food form is, to create a product for this barcode instead. */
  readonly createHref: string;
  readonly onAttached: () => void;
  readonly onClose: () => void;
}

function failureText(t: StockMessages, error: unknown): string {
  const refusal = error instanceof ORPCError ? CatalogError.safeParse(error.data) : null;
  return refusal?.success === true && refusal.data.code === "barcode_taken" ? t("barcode_taken") : t("error_other");
}

export function AddBarcodeDialog(props: AddBarcodeProps) {
  const { t, locale, barcode } = props;
  const api = useStockApi();
  const queryClient = useQueryClient();
  const id = useId();
  const listId = `${id}-list`;
  const foods = useQuery(api.catalog.listFoods.queryOptions());
  const barcodes = useQuery(api.catalog.listAllBarcodes.queryOptions());
  const nameOf = useProductName(locale);
  const products = useMemo(() => {
    const list: Choice[] = [];
    if (barcodes.data === undefined) {
      return list;
    }
    const withBarcode = new Set(barcodes.data.map((row) => row.product_id));
    for (const view of foods.data ?? []) {
      if (view.kind === "product") {
        const { name, measure } = view.food;
        const { brand, package_size: size, loose } = view.product;
        list.push({ id: view.food.id, name, measure, loose, size, taken: withBarcode.has(view.food.id), label: nameOf({ name, measure, brand, size }), search: foldText(`${name} ${brand ?? ""}`) });
      }
    }
    return list.sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [barcodes.data, foods.data, locale, nameOf]);
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // A barcode that can't be saved (B3) can still be scanned: say why it can't be added.
  const savable = /^\d{8,14}$/u.test(barcode);
  // What a scan of it will add: a loose product's asks (B4).
  const adds = chosen === null || chosen.loose || chosen.size === null ? null : formatAmount(chosen.size, chosen.measure, locale);
  const attach = useMutation(api.catalog.setBarcode.mutationOptions({ onSuccess: async () => { await queryClient.invalidateQueries(); props.onAttached(); } }));
  // The box shows the chosen product's label: that is not something to search for, so the whole list is offered again.
  const wanted = chosen === null ? foldText(text.trim()) : "";
  const matches = exactFirst(products.filter((product) => product.search.includes(wanted)), wanted, (product) => [product.name, product.label]);
  const current = Math.min(active, matches.length - 1);
  const optionId = (index: number) => `${id}-option-${String(index)}`;
  const choose = (product: Choice) => {
    if (product.taken) {
      return;
    }
    setChosen(product);
    setText(product.label);
    setOpen(false);
  };
  const move = (step: number) => {
    const next = open ? Math.max(0, Math.min(matches.length - 1, current + step)) : 0;
    setActive(next);
    setOpen(true);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  };

  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen) { props.onClose(); } }}>
      {/* Focus goes to the panel itself, so opening it doesn't open the list or raise a phone's keyboard. */}
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.target instanceof HTMLElement) {
            event.target.focus();
          }
        }}
        // Escape closes the list first, and the panel only when the list is already closed.
        onEscapeKeyDown={(event) => {
          if (open) {
            event.preventDefault();
            setOpen(false);
          }
        }}
        closeLabel={t("barcode_close")}
        className="top-0 start-auto end-0 flex h-dvh max-w-full translate-x-0 translate-y-0 flex-col gap-4 overflow-y-auto rounded-none sm:max-w-[25rem] rtl:translate-x-0"
      >
        <div className="flex flex-col gap-1 pe-8">
          <DialogTitle>{t("barcode_title")}</DialogTitle>
          <DialogDescription><bdi>{barcode}</bdi></DialogDescription>
        </div>
        {attach.isSuccess ? (
          <>
            <p role="status">
              {chosen !== null && adds !== null ? t("barcode_added_amount", { name: chosen.label, amount: adds }) : t("barcode_added", { name: chosen?.label ?? "" })}
            </p>
            <Button type="button" className="h-11" onClick={props.onClose}>{t("barcode_done")}</Button>
          </>
        ) : (
          <>
            {attach.isError ? (
              <Alert variant="destructive">
                <AlertDescription>{failureText(t, attach.error)}</AlertDescription>
              </Alert>
            ) : null}
            <div className="flex flex-col gap-2">
              <Button asChild className="h-11">
                <a href={props.createHref}>{t("barcode_create")}</a>
              </Button>
              <p className="text-muted-foreground">{t("barcode_create_hint")}</p>
            </div>
            <p className="border-t pt-4">{t("barcode_or_existing")}</p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={id} className="font-medium">{t("add_product_label")}</label>
              <div className="relative">
                <Input
                  id={id}
                  role="combobox"
                  aria-expanded={open}
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={open && current >= 0 ? optionId(current) : undefined}
                  autoComplete="off"
                  className="h-11 pe-9"
                  placeholder={t("barcode_search")}
                  value={text}
                  onFocus={() => { setOpen(true); }}
                  onClick={() => { setOpen(true); }}
                  onBlur={() => { setOpen(false); }}
                  onChange={(event) => {
                    setText(event.target.value);
                    setChosen(null);
                    setActive(0);
                    setOpen(true);
                  }}
                  onKeyDown={(event) => {
                    const highlighted = matches[current];
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      event.preventDefault();
                      move(event.key === "ArrowDown" ? 1 : -1);
                    } else if (event.key === "Enter" && open && highlighted !== undefined) {
                      event.preventDefault();
                      choose(highlighted);
                    }
                  }}
                />
                <ChevronDown className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                {open ? (
                  // Pressing in the list must not take focus from the box, which would close the list before the choice is made.
                  <div id={listId} role="listbox" aria-label={t("barcode_products")} className="absolute inset-x-0 top-12 z-10 flex max-h-66 flex-col overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg" onMouseDown={(event) => { event.preventDefault(); }}>
                    {matches.map((product, index) => (
                      <button
                        key={product.id}
                        id={optionId(index)}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        aria-selected={product.id === chosen?.id}
                        aria-disabled={product.taken}
                        className={`min-h-11 shrink-0 rounded-md px-2.5 py-2 text-start aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-selected:font-semibold ${index === current ? "bg-muted" : ""}`}
                        onClick={() => { choose(product); }}
                      >
                        {product.label}
                        {product.taken ? <span className="block text-xs">{t("barcode_has_one")}</span> : null}
                      </button>
                    ))}
                    {matches.length > 0 ? null : (
                      <p className="px-2.5 py-3 text-muted-foreground">{foods.isError || barcodes.isError ? t("load_failed") : foods.data === undefined || barcodes.data === undefined ? t("loading") : t("barcode_no_match")}</p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            {adds === null ? (chosen?.loose === true ? <p role="status" className="text-muted-foreground">{t("barcode_will_ask")}</p> : null) : <p role="status" className="text-muted-foreground">{t("barcode_will_add", { amount: adds })}</p>}
            {savable ? null : <p role="alert" className="text-destructive">{t("barcode_wrong_format")}</p>}
            <Button type="button" variant="outline" className="h-11" disabled={chosen === null || !savable || attach.isPending} onClick={() => { if (chosen !== null) { attach.mutate({ barcode, product_id: chosen.id }); } }}>
              {t("barcode_attach")}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
