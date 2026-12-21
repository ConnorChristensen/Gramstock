"use client";
// The one screen that creates a food with everything it needs, and edits it later (B17): kind, name, measure, package size,
// barcodes, categories (made in place by typing a name, B16), what the date on the package means and the shelf lives, and "never
// kept in stock". Nothing is reachable only after saving. Rarely needed boxes are folded away, not moved to another step.
// A new name is checked against the foods that already exist before saving (B15). The dates and "not stocked" belong to stock and
// are left out when stock is not installed.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { FoodId as FoodIdSchema, newId, type FoodId } from "@gramstock/shared/ids";
import { foldText } from "@gramstock/shared/text";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useCatalogApi, type CatalogApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import {
  cleanText,
  emptyForm,
  MAX_BARCODE,
  MAX_DAYS,
  MAX_NAME,
  numberText,
  readForm,
  type BarcodeRow,
  type FormErrorCode,
  type FormErrors,
  type FormState,
  type Kind,
} from "./food-form-model.ts";
import { newProgress, saveFood, type Original, type ParentChoice } from "./food-save.ts";
import { catalogMessages, type CatalogMessages, type Locale } from "./messages.ts";

const PAGE = "mx-auto flex w-full max-w-xl flex-col gap-5 p-2 sm:p-4";
/** The most categories offered at once: past it, the person types more. */
const MOST_LISTED = 8;
const SELECT =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";

/** The form for a new food, or for the food with this ID. The ID is the route's text, so a wrong one is shown as not found. */
export function FoodForm(props: { locale: Locale; foodId?: string }) {
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  // Saving and then "add another" or "keep editing" starts the form afresh: a new ID, or the food as it now is.
  const [generation, setGeneration] = useState(0);
  const again = () => { setGeneration((value) => value + 1); };
  if (props.foodId === undefined) {
    return <FoodFormBody key={generation} t={t} locale={props.locale} original={null} onAgain={again} />;
  }
  const id = FoodIdSchema.safeParse(props.foodId);
  return id.success ? <EditLoader key={generation} t={t} locale={props.locale} id={id.data} onAgain={again} /> : <Failed t={t} />;
}

function Failed(props: { t: CatalogMessages; retry?: () => void }) {
  const { t } = props;
  return (
    <section className={PAGE}>
      <Alert variant="destructive">
        <AlertDescription>{t("load_failed")}</AlertDescription>
      </Alert>
      {props.retry === undefined ? null : <Button type="button" variant="outline" className="h-11 px-4" onClick={props.retry}>{t("retry")}</Button>}
    </section>
  );
}

/** Reads the food, its categories, barcodes and stock settings, then shows the form with them filled in. */
function EditLoader(props: { t: CatalogMessages; locale: Locale; id: FoodId; onAgain: () => void }) {
  const { t } = props;
  const { catalog, stock } = useCatalogApi();
  const food = useQuery(catalog.getFood.queryOptions({ input: { id: props.id } }));
  const parents = useQuery(catalog.parents.queryOptions({ input: { id: props.id } }));
  const barcodes = useQuery(catalog.listBarcodes.queryOptions({ input: { id: props.id } }));
  if (food.isError || parents.isError || barcodes.isError) {
    return (
      <Failed
        t={t}
        retry={() => {
          void food.refetch();
          void parents.refetch();
          void barcodes.refetch();
        }}
      />
    );
  }
  if (food.data === undefined || parents.data === undefined || barcodes.data === undefined) {
    return <Loading t={t} />;
  }
  const original = { view: food.data, parents: parents.data.map((parent) => parent.food.id), barcodes: barcodes.data, shelfLife: null, notStocked: false };
  const names = parents.data.map((parent) => ({ kind: "existing", id: parent.food.id, name: parent.food.name }) as const);
  if (stock === null) {
    return <FoodFormBody t={t} locale={props.locale} original={original} parents={names} onAgain={props.onAgain} />;
  }
  return <WithStockSettings {...props} stock={stock} original={original} parents={names} />;
}

/** The part of an edit that stock keeps: the food's own shelf-life settings and whether it is never kept in stock. */
function WithStockSettings(props: { t: CatalogMessages; locale: Locale; id: FoodId; stock: NonNullable<CatalogApi["stock"]>; original: Original; parents: readonly ParentChoice[]; onAgain: () => void }) {
  const { t, stock } = props;
  const shelfLife = useQuery(stock.getFoodShelfLife.queryOptions({ input: { food_id: props.id } }));
  const available = useQuery(stock.available.queryOptions({ input: { food_id: props.id } }));
  if (shelfLife.isError || available.isError) {
    return (
      <Failed
        t={t}
        retry={() => {
          void shelfLife.refetch();
          void available.refetch();
        }}
      />
    );
  }
  if (shelfLife.data === undefined || available.data === undefined) {
    return <Loading t={t} />;
  }
  const original = { ...props.original, shelfLife: shelfLife.data, notStocked: available.data.status === "not_stocked" };
  return <FoodFormBody t={t} locale={props.locale} original={original} parents={props.parents} onAgain={props.onAgain} />;
}

function Loading(props: { t: CatalogMessages }) {
  return (
    <section className={PAGE} role="status">
      <span className="sr-only">{props.t("loading")}</span>
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </section>
  );
}

interface BodyProps {
  readonly t: CatalogMessages;
  readonly locale: Locale;
  /** The food as it was read, or null for a new one. */
  readonly original: Original | null;
  readonly parents?: readonly ParentChoice[];
  readonly onAgain: () => void;
}

/** What the boxes hold when an edit opens. */
function stateOf(original: Original, locale: Locale): FormState {
  const { view, shelfLife } = original;
  const product = view.kind === "product" ? view.product : null;
  return {
    ...emptyForm(view.kind),
    name: view.food.name,
    measure: view.food.measure,
    loose: product?.loose ?? false,
    brand: product?.brand ?? "",
    packageSize: numberText(product?.package_size ?? null, locale),
    barcodes: original.barcodes.map((barcode) => ({ key: barcode.barcode, code: barcode.barcode, perScan: String(barcode.packages_per_scan) })),
    dateType: shelfLife?.date_type ?? "",
    sealedDays: shelfLife?.sealed_days?.toString() ?? "",
    openedDays: shelfLife?.opened_days?.toString() ?? "",
    frozenDays: shelfLife?.frozen_days?.toString() ?? "",
    thawedDays: shelfLife?.thawed_days?.toString() ?? "",
    usuallyFrozen: shelfLife?.usually_frozen == null ? "" : shelfLife.usually_frozen ? "yes" : "no",
    notStocked: original.notStocked,
  };
}

function FoodFormBody(props: BodyProps) {
  const { t, locale, original } = props;
  const editing = original !== null;
  const api = useCatalogApi();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(() => (original === null ? emptyForm("product") : stateOf(original, locale)));
  const [parents, setParents] = useState<readonly ParentChoice[]>(props.parents ?? []);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // The ID is chosen here, once, so saving twice never makes two foods (ERD rule 6.8); the barcode rows get their own keys.
  const [id] = useState<FoodId>(() => original?.view.food.id ?? newId(FoodIdSchema));
  const [started, setStarted] = useState(false);
  const progress = useRef(newProgress());
  const nextKey = useRef(0);
  const change = (patch: Partial<FormState>) => { setForm((current) => ({ ...current, ...patch })); };

  const read = readForm(form);
  const errors: FormErrors = read.ok ? {} : read.errors;
  const shown = (field: string): FormErrorCode | null => (submitted ? (errors[field] ?? null) : null);

  // B15: a new name is checked against the foods there already are, after a short pause in typing.
  const typed = cleanText(form.name);
  const [checked, setChecked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => { setChecked(typed); }, 300);
    return () => { clearTimeout(timer); };
  }, [typed]);
  const checkable = !editing && checked !== "" && checked.length <= MAX_NAME;
  const duplicates = useQuery({ ...api.catalog.findDuplicates.queryOptions({ input: { name: checked } }), enabled: checkable });
  const matches = checkable ? (duplicates.data ?? []) : [];
  const [different, setDifferent] = useState("");
  // The check is advice, so a failed one does not stop saving; but while the answer for what is typed is still coming, saving waits.
  const checking = !editing && typed !== "" && typed.length <= MAX_NAME && (checked !== typed || (checkable && duplicates.isPending));
  const blockedByMatches = matches.length > 0 && different !== typed;

  const categoriesQuery = useQuery(api.catalog.listFoods.queryOptions());
  const save = useMutation({
    mutationFn: async () => {
      if (!read.ok) {
        return;
      }
      await saveFood(
        api,
        { id, kind: form.kind, measure: form.measure, loose: form.loose, form: read.value, parents, original },
        progress.current,
      );
    },
    onSuccess: async () => {
      setFailure(null);
      setSaved(typed);
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      setStarted(progress.current.foodSaved);
      setFailure(errorMessage(t, error));
    },
  });

  if (saved !== null) {
    return (
      <section className={PAGE}>
        <Alert>
          <AlertDescription>{t(editing ? "saved_edit" : "saved_create", { name: saved })}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11 px-4" onClick={props.onAgain}>{t(editing ? "edit_again" : "another")}</Button>
          <a href="/stock" className="inline-flex h-11 items-center px-2 text-sm underline">{t("back_to_stock")}</a>
        </div>
      </section>
    );
  }

  const product = form.kind === "product";
  const packaged = product && !form.loose;
  const unit = form.measure === "g" ? t("unit_g") : t("unit_ml");
  const stock = api.stock !== null;
  const send = () => {
    setSubmitted(true);
    setFailure(null);
    if (!read.ok || checking || blockedByMatches) {
      return;
    }
    save.mutate();
  };
  const categories = (categoriesQuery.data ?? []).flatMap((view) => (view.kind === "category" && view.food.id !== id ? [{ id: view.food.id, name: view.food.name }] : []));
  const addBarcode = () => {
    const row: BarcodeRow = { key: `new-${String(nextKey.current)}`, code: "", perScan: "1" };
    nextKey.current += 1;
    change({ barcodes: [...form.barcodes, row] });
  };
  const setBarcode = (key: string, patch: Partial<BarcodeRow>) => {
    change({ barcodes: form.barcodes.map((row) => (row.key === key ? { ...row, ...patch } : row)) });
  };

  return (
    <form
      className={PAGE}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t(editing ? "title_edit" : "title_create")}</h1>
        <a href="/stock" className="text-sm underline">{t("back_to_stock")}</a>
      </div>

      {editing ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">{t("kind_legend")}</legend>
          <Choice name="kind" checked={product} label={t("kind_product")} hint={t("kind_product_hint")} onSelect={() => { change({ kind: "product" satisfies Kind }); }} />
          <Choice name="kind" checked={!product} label={t("kind_category")} hint={t("kind_category_hint")} onSelect={() => { change({ kind: "category" satisfies Kind, loose: false }); }} />
        </fieldset>
      )}

      <Field label={t("name_label")} hint={t(product ? "name_hint_product" : "name_hint_category")} error={fieldError(t, shown("name"))}>
        <Input value={form.name} autoFocus={!editing} aria-invalid={shown("name") !== null} onChange={(event) => { change({ name: event.target.value }); }} />
      </Field>

      {matches.length === 0 ? null : (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p className="font-medium">{t("duplicates_title")}</p>
              <p>{t("duplicates_body")}</p>
              <ul className="flex flex-col gap-1">
                {matches.map((match) => (
                  <li key={match.food.id}>
                    <a href={`/foods/${match.food.id}`} className="underline" aria-label={t("duplicates_open", { name: match.food.name })}>{match.food.name}</a>
                  </li>
                ))}
              </ul>
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="size-5" checked={different === typed} onChange={(event) => { setDifferent(event.target.checked ? typed : ""); }} />
                {t("duplicates_different")}
              </label>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {editing ? (
        <p className="text-sm text-muted-foreground">{t("measure_fixed", { unit })}</p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">{t("measure_legend")}</legend>
          <Choice name="measure" checked={form.measure === "g"} label={t("measure_g")} hint={null} onSelect={() => { change({ measure: "g" satisfies Measure }); }} />
          <Choice name="measure" checked={form.measure === "ml"} label={t("measure_ml")} hint={null} onSelect={() => { change({ measure: "ml" satisfies Measure }); }} />
        </fieldset>
      )}

      {product ? (
        <>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-5" checked={form.loose} onChange={(event) => { change({ loose: event.target.checked }); }} />
            {t("loose_label")}
          </label>
          {packaged ? (
            <>
              <Field label={t("brand_label")} hint={t("brand_optional")} error={fieldError(t, shown("brand"))}>
                <Input value={form.brand} aria-invalid={shown("brand") !== null} onChange={(event) => { change({ brand: event.target.value }); }} />
              </Field>
              <Field label={t("size_label", { unit })} hint={t("size_hint")} error={fieldError(t, shown("size"))}>
                <Input inputMode="decimal" value={form.packageSize} aria-invalid={shown("size") !== null} onChange={(event) => { change({ packageSize: event.target.value }); }} />
              </Field>
            </>
          ) : null}
          <fieldset className="flex flex-col gap-3">
            <legend className="font-medium">{t("barcodes_legend")}</legend>
            <p className="text-sm text-muted-foreground">{t(form.loose ? "barcodes_hint_loose" : "barcodes_hint")}</p>
            {form.barcodes.map((row, index) => {
              const number = index + 1;
              return (
                <div key={row.key} className="flex flex-col gap-1">
                  <div className="flex items-start gap-2">
                    <Input
                      className="h-11 flex-1"
                      inputMode="numeric"
                      value={row.code}
                      aria-label={t("barcode_label", { number })}
                      aria-invalid={shown(`barcode:${row.key}`) !== null}
                      onChange={(event) => { setBarcode(row.key, { code: event.target.value }); }}
                    />
                    {form.loose ? null : (
                      <Input
                        className="h-11 w-20"
                        inputMode="numeric"
                        value={row.perScan}
                        aria-label={t("barcode_per_scan_label", { number })}
                        title={t("barcode_per_scan_hint")}
                        aria-invalid={shown(`per_scan:${row.key}`) !== null}
                        onChange={(event) => { setBarcode(row.key, { perScan: event.target.value }); }}
                      />
                    )}
                    <Button type="button" variant="outline" className="h-11 px-3" aria-label={t("barcode_remove", { number })} onClick={() => { change({ barcodes: form.barcodes.filter((other) => other.key !== row.key) }); }}>
                      <span aria-hidden="true">{"×"}</span>
                    </Button>
                  </div>
                  <FieldError text={fieldError(t, shown(`barcode:${row.key}`) ?? shown(`per_scan:${row.key}`))} />
                </div>
              );
            })}
            <div>
              <Button type="button" variant="outline" className="h-11 px-4" onClick={addBarcode}>{t("barcode_add")}</Button>
            </div>
          </fieldset>
        </>
      ) : null}

      <CategoryPicker t={t} categories={categories} parents={parents} onChange={setParents} loaded={categoriesQuery.data !== undefined} />

      {stock ? (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="font-medium">{t("stock_legend")}</legend>
            <Field label={t("date_type_label")} hint={t("date_type_hint")} error={null}>
              <select className={SELECT} value={form.dateType} onChange={(event) => { change({ dateType: dateTypeOf(event.target.value) }); }}>
                <option value="">{t("date_type_unset")}</option>
                <option value="best_before">{t("date_type_best_before")}</option>
                <option value="use_by">{t("date_type_use_by")}</option>
                <option value="none">{t("date_type_none")}</option>
              </select>
            </Field>
            <details className="rounded-md border p-3">
              <summary className="min-h-8 cursor-pointer font-medium">{t("shelf_more")}</summary>
              <div className="mt-3 flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">{t("shelf_more_hint")}</p>
                <Field label={t("sealed_days_label")} hint={null} error={fieldError(t, shown("sealed"))}>
                  <Input inputMode="numeric" value={form.sealedDays} aria-invalid={shown("sealed") !== null} onChange={(event) => { change({ sealedDays: event.target.value }); }} />
                </Field>
                <Field label={t("opened_days_label")} hint={null} error={fieldError(t, shown("opened"))}>
                  <Input inputMode="numeric" value={form.openedDays} aria-invalid={shown("opened") !== null} onChange={(event) => { change({ openedDays: event.target.value }); }} />
                </Field>
                <Field label={t("frozen_days_label")} hint={null} error={fieldError(t, shown("frozen"))}>
                  <Input inputMode="numeric" value={form.frozenDays} aria-invalid={shown("frozen") !== null} onChange={(event) => { change({ frozenDays: event.target.value }); }} />
                </Field>
                <Field label={t("thawed_days_label")} hint={null} error={fieldError(t, shown("thawed"))}>
                  <Input inputMode="numeric" value={form.thawedDays} aria-invalid={shown("thawed") !== null} onChange={(event) => { change({ thawedDays: event.target.value }); }} />
                </Field>
                <Field label={t("usually_frozen_label")} hint={null} error={null}>
                  <select className={SELECT} value={form.usuallyFrozen} onChange={(event) => { change({ usuallyFrozen: frozenChoiceOf(event.target.value) }); }}>
                    <option value="">{t("usually_frozen_unset")}</option>
                    <option value="yes">{t("usually_frozen_yes")}</option>
                    <option value="no">{t("usually_frozen_no")}</option>
                  </select>
                </Field>
              </div>
            </details>
          </fieldset>
          <details className="rounded-md border p-3">
            <summary className="min-h-8 cursor-pointer font-medium">{t("rare_more")}</summary>
            <label className="mt-3 flex min-h-11 items-start gap-2 text-sm font-medium">
              <input type="checkbox" className="mt-0.5 size-5" checked={form.notStocked} onChange={(event) => { change({ notStocked: event.target.checked }); }} />
              <span className="flex flex-col gap-1">
                {t("not_stocked_label")}
                <span className="font-normal text-muted-foreground">{t("not_stocked_hint")}</span>
              </span>
            </label>
          </details>
        </>
      ) : null}

      {submitted && !read.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{t("error_form_invalid")}</AlertDescription>
        </Alert>
      ) : null}
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>
            {failure}
            {started && !editing ? <span className="mt-1 block">{t("save_partly")}</span> : null}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2">
        <Button type="submit" className="h-11 px-4" disabled={save.isPending || checking}>{t(save.isPending ? "saving" : editing ? "save_edit" : "save_create")}</Button>
      </div>
    </form>
  );
}

function dateTypeOf(value: string): FormState["dateType"] {
  return value === "best_before" || value === "use_by" || value === "none" ? value : "";
}

function frozenChoiceOf(value: string): FormState["usuallyFrozen"] {
  return value === "yes" || value === "no" ? value : "";
}

/** A refusal from the form's own checks as a message. */
function fieldError(t: CatalogMessages, code: FormErrorCode | null): string | null {
  switch (code) {
    case null:
      return null;
    case "name_required":
      return t("error_name_required");
    case "name_too_long":
      return t("error_name_too_long", { max: MAX_NAME });
    case "brand_too_long":
      return t("error_brand_too_long", { max: MAX_NAME });
    case "size_invalid":
      return t("error_size_invalid");
    case "size_required":
      return t("error_size_required");
    case "barcode_invalid":
      return t("error_barcode_invalid", { max: MAX_BARCODE });
    case "barcode_repeated":
      return t("error_barcode_repeated");
    case "per_scan_invalid":
      return t("error_per_scan_invalid");
    case "days_invalid":
      return t("error_days_invalid", { max: MAX_DAYS });
  }
}

function Choice(props: { name: string; checked: boolean; label: string; hint: string | null; onSelect: () => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2 text-sm font-medium">
      <input type="radio" name={props.name} className="mt-0.5 size-5" checked={props.checked} onChange={props.onSelect} />
      <span className="flex flex-col gap-0.5">
        {props.label}
        {props.hint === null ? null : <span className="font-normal text-muted-foreground">{props.hint}</span>}
      </span>
    </label>
  );
}

/** A labelled box with its hint and, below, what is wrong with it. The label is tied to the box by being around it. */
function Field(props: { label: string; hint: string | null; error: string | null; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {props.label}
      {props.children}
      {props.hint === null ? null : <span className="font-normal text-muted-foreground">{props.hint}</span>}
      <FieldError text={props.error} />
    </label>
  );
}

function FieldError(props: { text: string | null }) {
  return props.text === null ? null : <span role="alert" className="text-sm font-normal text-destructive">{props.text}</span>;
}

interface CategoryChoice {
  readonly id: FoodId;
  readonly name: string;
}

/**
 * The categories the food is in (B2, B16): chosen from the existing ones by typing part of a name, or made in place by typing a new
 * one, with no separate screen. One line says what a category does, wherever one can be made.
 */
function CategoryPicker(props: {
  t: CatalogMessages;
  categories: readonly CategoryChoice[];
  parents: readonly ParentChoice[];
  loaded: boolean;
  onChange: (parents: readonly ParentChoice[]) => void;
}) {
  const { t, parents } = props;
  const [text, setText] = useState("");
  const wanted = foldText(cleanText(text));
  const chosen = new Set(parents.map((parent) => parent.id));
  const matches = wanted === "" ? [] : props.categories.filter((category) => !chosen.has(category.id) && foldText(category.name).includes(wanted));
  // A name that is already a category, chosen or not, is picked, not made again.
  const exists = [...props.categories, ...parents].some((category) => foldText(category.name) === wanted);
  const nameOk = cleanText(text).length >= 1 && cleanText(text).length <= MAX_NAME;
  const add = (parent: ParentChoice) => {
    props.onChange([...parents, parent]);
    setText("");
  };
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="font-medium">{t("categories_legend")}</legend>
      <p className="text-sm text-muted-foreground">{t("categories_hint")}</p>
      {parents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("categories_none")}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {parents.map((parent) => (
            <li key={parent.id} className="flex items-center gap-1 rounded-md border py-1 ps-3 pe-1">
              <span>{parent.name}</span>
              {parent.kind === "new" ? <Badge variant="secondary">{t("categories_new_badge")}</Badge> : null}
              <Button type="button" variant="ghost" size="sm" className="h-9 px-2" aria-label={t("categories_remove", { name: parent.name })} onClick={() => { props.onChange(parents.filter((other) => other.id !== parent.id)); }}>
                <span aria-hidden="true">{"×"}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Input
        type="search"
        className="h-11"
        value={text}
        aria-label={t("categories_search_label")}
        placeholder={t("categories_search_placeholder")}
        disabled={!props.loaded}
        onChange={(event) => { setText(event.target.value); }}
      />
      {matches.length === 0 && (exists || !nameOk || wanted === "") ? null : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-md border">
          {matches.slice(0, MOST_LISTED).map((category) => (
            <li key={category.id}>
              <button type="button" className="flex min-h-11 w-full items-center px-3 py-2 text-start hover:bg-muted" onClick={() => { add({ kind: "existing", id: category.id, name: category.name }); }}>
                {category.name}
              </button>
            </li>
          ))}
          {exists || !nameOk || wanted === "" ? null : (
            <li>
              <button type="button" className="flex min-h-11 w-full items-center px-3 py-2 text-start font-medium hover:bg-muted" onClick={() => { add({ kind: "new", id: newId(FoodIdSchema), name: cleanText(text) }); }}>
                {t("categories_create", { name: cleanText(text) })}
              </button>
            </li>
          )}
        </ul>
      )}
      {matches.length > MOST_LISTED ? <p className="text-sm text-muted-foreground">{t("categories_more", { count: matches.length - MOST_LISTED })}</p> : null}
    </fieldset>
  );
}
