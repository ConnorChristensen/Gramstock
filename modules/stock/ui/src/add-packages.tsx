"use client";
// Adding a package by hand (D1, D13), as one form: find the product, type the date as printed (C6), say whether it goes straight
// into the freezer, and for a loose product how much there is. The caller chooses the package's ID, kept while the dialog is open,
// so sending the form twice adds it once (ERD rule 6.8).
import { useMutation, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { FoodId, PackageId, newId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { useStockApi } from "./api.tsx";
import { parseAmount, parseDateText } from "./add-form.ts";
import { errorMessage } from "./errors.ts";
import { Field, type Status } from "./field.tsx";
import { formatFullDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";
import { useProductName } from "./product-name.ts";
import type { Product } from "./stock-model.ts";

/** The most products listed at once: past it, the person narrows the search. */
const MOST_LISTED = 6;
/** Stands in for the product in a query that is switched off until one is chosen. */
const NO_FOOD = FoodId.parse("00000000-0000-7000-8000-000000000000");

interface Choice extends Product {
  readonly id: FoodId;
  readonly measure: Measure;
  readonly loose: boolean;
}

export interface AddPackagesProps {
  readonly t: StockMessages;
  readonly locale: Locale;
  readonly onClose: () => void;
  /** Called after the packages were added, with the product's name and how many. */
  readonly onAdded: (name: string, count: number) => Promise<void>;
}

export function AddPackagesDialog(props: AddPackagesProps) {
  const { t } = props;
  const [chosen, setChosen] = useState<Choice | null>(null);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) { props.onClose(); } }}>
      <DialogContent closeLabel={t("details_close")} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("add_title")}</DialogTitle>
          <DialogDescription>{t("add_required")}</DialogDescription>
        </DialogHeader>
        {/* A new product starts the other boxes afresh. */}
        <PackageForm key={chosen?.id ?? ""} {...props} product={chosen} onChoose={setChosen} />
      </DialogContent>
    </Dialog>
  );
}

function ProductBox(props: AddPackagesProps & { product: Choice | null; onChoose: (choice: Choice | null) => void }) {
  const { t, locale } = props;
  const api = useStockApi();
  const id = useId();
  const nameOf = useProductName(locale);
  const [search, setSearch] = useState("");
  const foods = useQuery(api.catalog.listFoods.queryOptions());
  const products = useMemo(() => {
    const list: Choice[] = [];
    for (const view of foods.data ?? []) {
      if (view.kind === "product") {
        list.push({ id: view.food.id, name: view.food.name, measure: view.food.measure, brand: view.product.brand, size: view.product.package_size, loose: view.product.loose });
      }
    }
    return list;
  }, [foods.data]);
  const wanted = foldText(search.trim());
  const matches = products.filter((product) => wanted === "" || foldText(`${product.name} ${product.brand ?? ""}`).includes(wanted));
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {t("add_product_label")}
        <span aria-hidden="true">{" *"}</span>
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          id={id}
          type="search"
          className="ps-8 max-md:h-11"
          autoFocus={props.product === null}
          aria-required="true"
          value={props.product === null ? search : nameOf(props.product)}
          onChange={(event) => {
            setSearch(event.target.value);
            props.onChoose(null);
          }}
        />
      </div>
      {props.product !== null ? null : foods.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
      ) : foods.data === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : matches.length === 0 ? (
        <p className="text-sm text-muted-foreground">{products.length === 0 ? t("add_no_products") : t("add_no_matches")}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y rounded-md border">
            {matches.slice(0, MOST_LISTED).map((product) => (
              <li key={product.id}>
                <button type="button" className="flex min-h-11 w-full items-center px-3 py-2 text-start hover:bg-muted" onClick={() => { props.onChoose(product); }}>
                  {nameOf(product)}
                </button>
              </li>
            ))}
          </ul>
          {matches.length > MOST_LISTED ? <p className="text-sm text-muted-foreground">{t("add_more_matches", { count: matches.length - MOST_LISTED })}</p> : null}
        </>
      )}
      <p className="text-sm text-muted-foreground">{t("add_product_hint")}</p>
    </div>
  );
}

function PackageForm(props: AddPackagesProps & { product: Choice | null; onChoose: (choice: Choice | null) => void }) {
  const { t, locale, product } = props;
  const api = useStockApi();
  // The household's order for typing a date (C6): until it has been read, adding waits rather than reading digits in a guessed order.
  const settings = useQuery(api.stock.householdSettings.queryOptions());
  const order = settings.data?.printed_date_order ?? "dmy";
  // What the date means, whether one has to be typed, and where the product is usually kept.
  const shelfLife = useQuery({ ...api.stock.effectiveShelfLife.queryOptions({ input: { food_id: product?.id ?? NO_FOOD } }), enabled: product !== null });
  const nameOf = useProductName(locale);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [askedFrozen, setAskedFrozen] = useState<boolean | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Kept for as long as the form is open: a second send of the same form adds nothing more.
  const [packageId] = useState(() => newId(PackageId));
  const add = useMutation(
    api.stock.addPackages.mutationOptions({
      onSuccess: async (added) => {
        await props.onAdded(product === null ? "" : nameOf(product), added.length);
      },
      onError: (error) => {
        setFailure(errorMessage(t, error));
      },
    }),
  );

  const resolved = shelfLife.data;
  const usualFrozen = resolved !== undefined && "value" in resolved.usually_frozen && resolved.usually_frozen.value;
  const frozen = askedFrozen ?? usualFrozen;
  const dateType = resolved !== undefined && "value" in resolved.date_type ? resolved.date_type.value : null;
  // Without a default shelf life for where it goes, the date on the package is the only date there is.
  const dateRequired = resolved !== undefined && !("value" in (frozen ? resolved.frozen_days : resolved.sealed_days));
  // A loose product has no package size: it asks how much (D1).
  const needsAmount = product !== null && (product.loose || product.size === null);
  const amountResult = needsAmount ? parseAmount(amount) : ({ ok: true, value: null } as const);
  const dateResult = parseDateText(date, order);
  // While the digits are still too few the line says so quietly, and turns red only for a date that cannot be right.
  const dateStatus: Status | null = !dateResult.ok
    ? { text: t(`add_date_error_${dateResult.error}`), tone: dateResult.error === "wrong_length" ? "note" : "error" }
    : dateResult.value === null
      ? null
      : { text: t("add_date_reads", { date: formatFullDate(dateResult.value, locale) }), tone: "note" };
  const send = () => {
    setSubmitted(true);
    setFailure(null);
    if (product === null || settings.data === undefined || !amountResult.ok || !dateResult.ok) {
      return;
    }
    add.mutate({ ids: [packageId], product_id: product.id, amount: amountResult.value, date: dateType === "none" ? null : dateResult.value, frozen: askedFrozen, added_via: "manual" });
  };

  const unit = product?.measure === "g" ? t("unit_g") : t("unit_ml");
  const dateLabel = dateType === "best_before" ? t("add_date_label_best_before") : dateType === "use_by" ? t("add_date_label_use_by") : t("add_date_label");
  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <ProductBox {...props} />
      {needsAmount ? (
        <Field label={t("add_amount_label", { unit })} required hint={t("add_amount_hint")} status={submitted && !amountResult.ok ? { text: t("add_amount_invalid"), tone: "error" } : null}>
          <Input inputMode="decimal" className="max-md:h-11" aria-required="true" value={amount} autoFocus onChange={(event) => { setAmount(event.target.value); }} />
        </Field>
      ) : null}
      {product === null || dateType === "none" ? null : (
        <Field label={dateLabel} required={dateRequired} hint={t(dateRequired ? "add_date_hint_required" : "add_date_hint", { format: t(`date_format_${order}`), example: t(`date_example_${order}`) })} status={dateStatus}>
          <Input inputMode="numeric" className="max-md:h-11" aria-required={dateRequired} value={date} autoFocus={!needsAmount} onChange={(event) => { setDate(event.target.value); }} />
        </Field>
      )}
      {product === null ? null : (
        <label className="flex items-center gap-2 text-sm max-md:min-h-11">
          <input type="checkbox" className="size-4 accent-primary" checked={frozen} onChange={(event) => { setAskedFrozen(event.target.checked); }} />
          {t("add_freezer")}
        </label>
      )}
      <DialogFooter className="flex-row justify-end">
        <Button type="button" variant="outline" className="max-md:h-11" onClick={props.onClose}>{t("add_cancel")}</Button>
        <Button type="submit" className="max-md:h-11" disabled={product === null || add.isPending || settings.data === undefined || !dateResult.ok}>{t("add_submit")}</Button>
      </DialogFooter>
    </form>
  );
}
