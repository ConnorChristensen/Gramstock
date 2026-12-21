"use client";
// Adding packages by hand (D1, D13): choose a product, say how many packages and what date is printed on them, and for a loose
// product how much there is. The date is typed as printed and read for the person's locale (C6). The caller chooses every package's
// ID, kept while the dialog is open, so sending the form twice adds the packages once (ERD rule 6.8).
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId, PackageId } from "@gramstock/shared/ids";
import { PackageId as PackageIdSchema, newId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";
import { MAX_PACKAGES_PER_CALL } from "@gramstock/stock-contract/inputs";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { useStockApi } from "./api.tsx";
import { parseAmount, parseCount, parseDateText } from "./add-form.ts";
import { errorMessage } from "./errors.ts";
import { formatAmount, formatDate } from "./format.ts";
import type { Locale, StockMessages } from "./messages.ts";

/** The most products listed at once: past it, the person narrows the search. */
const MOST_LISTED = 30;

interface Choice {
  readonly id: FoodId;
  readonly name: string;
  readonly measure: Measure;
  readonly packageSize: number | null;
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
      <DialogContent closeLabel={t("details_close")} className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("add_title")}</DialogTitle>
          <DialogDescription>{t("add_description")}</DialogDescription>
        </DialogHeader>
        {chosen === null ? <ProductPicker {...props} onChoose={setChosen} /> : <PackageForm {...props} product={chosen} onChange={() => { setChosen(null); }} />}
      </DialogContent>
    </Dialog>
  );
}

function ProductPicker(props: AddPackagesProps & { onChoose: (choice: Choice) => void }) {
  const { t } = props;
  const api = useStockApi();
  const [search, setSearch] = useState("");
  const foods = useQuery(api.catalog.listFoods.queryOptions());
  const products = useMemo(() => {
    const list: Choice[] = [];
    for (const view of foods.data ?? []) {
      if (view.kind === "product") {
        list.push({ id: view.food.id, name: view.food.name, measure: view.food.measure, packageSize: view.product.package_size, loose: view.product.loose });
      }
    }
    return list;
  }, [foods.data]);
  const wanted = foldText(search.trim());
  const matches = products.filter((product) => wanted === "" || foldText(product.name).includes(wanted));
  return (
    <div className="flex flex-col gap-3">
      <Input type="search" value={search} autoFocus aria-label={t("add_search_label")} placeholder={t("search_placeholder")} onChange={(event) => { setSearch(event.target.value); }} />
      {foods.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{t("load_failed")}</AlertDescription>
        </Alert>
      ) : foods.data === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : matches.length === 0 ? (
        <p className="text-sm text-muted-foreground">{products.length === 0 ? t("add_no_products") : t("add_no_matches")}</p>
      ) : (
        <>
          <ul className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-md border">
            {matches.slice(0, MOST_LISTED).map((product) => (
              <li key={product.id}>
                <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start hover:bg-muted" onClick={() => { props.onChoose(product); }}>
                  <span>{product.name}</span>
                  <span className="text-sm text-muted-foreground">{product.loose ? t("add_loose") : product.packageSize === null ? null : formatAmount(product.packageSize, product.measure, props.locale)}</span>
                </button>
              </li>
            ))}
          </ul>
          {matches.length > MOST_LISTED ? <p className="text-sm text-muted-foreground">{t("add_more_matches", { count: matches.length - MOST_LISTED })}</p> : null}
        </>
      )}
    </div>
  );
}

function PackageForm(props: AddPackagesProps & { product: Choice; onChange: () => void }) {
  const { t, locale, product } = props;
  const api = useStockApi();
  // The household's order for typing a date (C6): until it has been read, adding waits rather than reading digits in a guessed order.
  const settings = useQuery(api.stock.householdSettings.queryOptions());
  const order = settings.data?.printed_date_order ?? "dmy";
  const [count, setCount] = useState("1");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // One ID per package, kept for as long as the form is open: a second send of the same form adds nothing more.
  const ids = useRef<PackageId[]>([]);
  // A loose product has no package size: it asks how much, and adds one package of that amount (D1).
  const size = product.loose ? null : product.packageSize;
  const needsAmount = size === null;
  const add = useMutation(
    api.stock.addPackages.mutationOptions({
      onSuccess: async (added) => {
        await props.onAdded(product.name, added.length);
      },
      onError: (error) => {
        setFailure(errorMessage(t, error));
      },
    }),
  );

  const countResult = needsAmount ? ({ ok: true, value: 1 } as const) : parseCount(count);
  const amountResult = needsAmount ? parseAmount(amount) : ({ ok: true, value: null } as const);
  const dateResult = parseDateText(date, order);
  // While the digits are still too few the line says so quietly, and turns red only for a date that cannot be right.
  const dateStatus: Status | null = !dateResult.ok
    ? { text: t(`add_date_error_${dateResult.error}`), tone: dateResult.error === "wrong_length" ? "note" : "error" }
    : dateResult.value === null
      ? null
      : { text: t("add_date_read", { date: formatDate(dateResult.value, locale) }), tone: "note" };
  const send = () => {
    setSubmitted(true);
    setFailure(null);
    if (settings.data === undefined || !countResult.ok || !amountResult.ok || !dateResult.ok) {
      return;
    }
    while (ids.current.length < countResult.value) {
      ids.current.push(newId(PackageIdSchema));
    }
    add.mutate({ ids: ids.current.slice(0, countResult.value), product_id: product.id, amount: amountResult.value, date: dateResult.value, added_via: "manual" });
  };

  const unit = product.measure === "g" ? t("unit_g") : t("unit_ml");
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium">{product.name}</p>
        <Button type="button" variant="ghost" size="sm" onClick={props.onChange}>{t("add_change_food")}</Button>
      </div>
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      {needsAmount ? (
        <Field label={t("add_amount_label", { unit })} hint={t("add_amount_hint")} status={submitted && !amountResult.ok ? { text: t("add_amount_invalid"), tone: "error" } : null}>
          <Input inputMode="decimal" value={amount} autoFocus onChange={(event) => { setAmount(event.target.value); }} />
        </Field>
      ) : (
        <Field
          label={t("add_count_label")}
          hint={t("add_count_hint", { size: formatAmount(size, product.measure, locale) })}
          status={submitted && !countResult.ok ? { text: t("add_count_invalid", { max: MAX_PACKAGES_PER_CALL }), tone: "error" } : null}
        >
          <Input inputMode="numeric" value={count} autoFocus onChange={(event) => { setCount(event.target.value); }} />
        </Field>
      )}
      <Field
        label={t("add_date_label")}
        hint={t("add_date_hint", { format: t(`date_format_${order}`), example: t(`date_example_${order}`) })}
        status={dateStatus}
      >
        <Input inputMode="numeric" value={date} onChange={(event) => { setDate(event.target.value); }} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.onClose}>{t("add_cancel")}</Button>
        <Button type="submit" className="h-11 px-4" disabled={add.isPending || settings.data === undefined || !dateResult.ok}>{t("add_submit")}</Button>
      </div>
    </form>
  );
}

/** What a field says about what was typed: an error, or a plain note such as how a date was read. */
interface Status {
  readonly text: string;
  readonly tone: "error" | "note";
}

/**
 * A labelled input with its hint, which stays as it is, and a line for what is said about the typing. That line has a fixed
 * height, so the form does not move as the text under the box changes while someone types. The label is tied to the input by being around it.
 */
function Field(props: { label: string; hint: string | null; status: Status | null; children: ReactNode }) {
  const { status } = props;
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {props.label}
      {props.children}
      {props.hint === null ? null : <span className="text-sm font-normal text-muted-foreground">{props.hint}</span>}
      <span role={status?.tone === "error" ? "alert" : undefined} className={`min-h-5 text-sm font-normal ${status?.tone === "error" ? "text-destructive" : "text-muted-foreground"}`}>
        {status?.text}
      </span>
    </label>
  );
}
