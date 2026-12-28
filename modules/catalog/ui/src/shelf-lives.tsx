"use client";
// The shelf lives (C2b), opened from the food list: each with its values and how many products use it, and an editor beside the
// list, over it on a phone. Deleting one that products use asks what they use instead.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, X } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FoodId } from "@gramstock/shared/ids";
import { newId, ShelfLifeId } from "@gramstock/shared/ids";
import type { DeleteShelfLifeInput, ShelfLifeListItem } from "@gramstock/stock-contract/inputs";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@gramstock/ui/components/dialog";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useMediaQuery } from "@gramstock/ui/hooks/use-media-query";
import { useCatalogApi, type CatalogApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { catalogMessages, type CatalogMessages, type Locale } from "./messages.ts";
import { useFoodName } from "./product-name.ts";
import { RequiredMark } from "./required-mark.tsx";
import { ShelfLifeFields } from "./shelf-life-fields.tsx";
import { describeShelfLife, draftOf, emptyValues, readValues, sameValues, shelfNameKey, twinOf, type ValuesDraft } from "./shelf-life-model.ts";
import { ShelfLifePicker } from "./shelf-life-pick.tsx";

/** From this width the editor sits beside the list; below it, over it. */
const WIDE = "(min-width: 1024px)";

type Stock = NonNullable<CatalogApi["stock"]>;

/** Which shelf life is open: one of the list, or a new one, whose ID is chosen here so a second try adds no second one. */
interface Open {
  readonly id: ShelfLifeId;
  readonly fresh: boolean;
}

export function ShelfLives(props: { locale: Locale }) {
  const { stock } = useCatalogApi();
  return stock === null ? null : <Page locale={props.locale} stock={stock} />;
}

function Page(props: { locale: Locale; stock: Stock }) {
  const { locale, stock } = props;
  const t = useMemo(() => catalogMessages(locale), [locale]);
  const shelfLives = useQuery(stock.listShelfLives.queryOptions());
  const [open, setOpen] = useState<Open | null>(null);
  const [done, setDone] = useState("");
  const wide = useMediaQuery(WIDE);
  const rows = shelfLives.data;
  const current = open === null ? undefined : rows?.find((row) => row.id === open.id);
  // One that is gone, deleted here or elsewhere, has no editor left.
  const showing = open !== null && rows !== undefined && (open.fresh || current !== undefined);
  const choose = (next: Open | null) => {
    setOpen(next);
    setDone("");
  };
  const add = () => { choose({ id: newId(ShelfLifeId), fresh: true }); };
  const title = current?.name ?? t("life_new_title");
  const editor = !showing ? null : (
    // A form of its own for each, so what was typed for one never shows under another's name.
    <Editor
      key={open.id}
      t={t}
      locale={locale}
      stock={stock}
      id={open.id}
      current={current}
      rows={rows}
      onOpen={(id) => { choose({ id, fresh: false }); }}
      onSaved={(name) => {
        setOpen({ id: open.id, fresh: false });
        setDone(t("life_saved", { name }));
      }}
      onDeleted={(message) => {
        setOpen(null);
        setDone(message);
      }}
    />
  );
  return (
    <div className="flex flex-1 items-start">
      <section className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-4 p-4 md:p-6">
        <div>
          <a href="/foods" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground md:min-h-8">
            <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
            {t("browse_title")}
          </a>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-semibold">{t("life_list")}</h1>
            <Button type="button" className="h-11 px-4" onClick={add}>{t("life_add")}</Button>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{t("life_page_hint")}</p>
        </div>
        {shelfLives.isError && rows === undefined ? (
          <div className="flex flex-col gap-2">
            <Alert variant="destructive">
              <AlertDescription>{t("life_page_failed")}</AlertDescription>
            </Alert>
            <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void shelfLives.refetch(); }}>{t("retry")}</Button>
          </div>
        ) : rows === undefined ? (
          <div role="status" className="flex flex-col gap-1">
            <span className="sr-only">{t("browse_loading")}</span>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-6 text-sm">
            <h2 className="font-medium">{t("life_empty_title")}</h2>
            <p className="text-muted-foreground">{t("life_empty_body")}</p>
            <Button type="button" variant="outline" className="h-11 px-4" onClick={add}>{t("life_add")}</Button>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-lg border text-sm">
            {rows.map((row) => (
              <li key={row.id}>
                <button type="button" aria-pressed={row.id === open?.id} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-muted aria-pressed:bg-muted" onClick={() => { choose({ id: row.id, fresh: false }); }}>
                  <span className="min-w-0 break-words">
                    <span className="block font-medium"><bdi>{row.name}</bdi></span>
                    <span className="block text-muted-foreground">{describeShelfLife(t, row)}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">{row.products.length === 0 ? t("life_not_used") : t("life_products", { count: row.products.length })}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p role="status" className="text-sm">{done}</p>
      </section>
      {wide && showing ? (
        <aside className="sticky top-0 flex h-dvh w-[25rem] shrink-0 flex-col border-s bg-background text-sm" aria-label={title}>
          <div className="flex items-start justify-between gap-2 border-b p-4">
            <h2 className="text-base font-medium break-words"><bdi>{title}</bdi></h2>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("life_close")} onClick={() => { choose(null); }}>
              <X aria-hidden="true" />
            </Button>
          </div>
          {editor}
        </aside>
      ) : null}
      {!wide && showing ? (
        <Dialog open onOpenChange={(isOpen) => { if (!isOpen) { choose(null); } }}>
          {/* Focus goes to the sheet itself, so opening it doesn't bring up a phone's keyboard. */}
          <DialogContent aria-describedby={undefined} onOpenAutoFocus={focusItself} closeLabel={t("life_close")} className="top-0 start-auto end-0 flex h-dvh max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 sm:max-w-full md:max-w-[25rem] rtl:translate-x-0">
            <DialogTitle className="border-b p-4 pe-12 break-words"><bdi>{title}</bdi></DialogTitle>
            {editor}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function focusItself(event: Event) {
  event.preventDefault();
  if (event.target instanceof HTMLElement) {
    event.target.focus();
  }
}

/** What has been typed, and the version of the shelf life it was typed over. */
interface Typed {
  readonly name: string;
  readonly values: ValuesDraft;
  readonly base: string | null;
}

function Editor(props: {
  t: CatalogMessages;
  locale: Locale;
  stock: Stock;
  id: ShelfLifeId;
  /** Undefined for one not saved yet. */
  current: ShelfLifeListItem | undefined;
  rows: readonly ShelfLifeListItem[];
  onOpen: (id: ShelfLifeId) => void;
  onSaved: (name: string) => void;
  onDeleted: (message: string) => void;
}) {
  const { t, stock, id, current, onSaved } = props;
  const queryClient = useQueryClient();
  const nameId = useId();
  const [typed, setTyped] = useState<Typed | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const saved: Typed = { name: current?.name ?? "", values: current === undefined ? emptyValues() : draftOf(current), base: current?.updated_at ?? null };
  // Untouched boxes follow the shelf life as it is now.
  const draft = typed ?? saved;
  const put = (patch: Partial<Typed>) => {
    setFailure(null);
    setTyped({ ...draft, ...patch });
  };
  const rest = props.rows.filter((row) => row.id !== id);
  const name = draft.name.trim();
  const nameTaken = name !== "" && rest.some((row) => shelfNameKey(row.name ?? "") === shelfNameKey(name));
  const values = readValues(draft.values);
  const twin = twinOf(draft.values, rest);
  const same = current !== undefined && name === current.name && sameValues(draft.values, saved.values);
  const bar = same ? "" : name === "" ? (typed === null ? "" : t("life_bar_name")) : nameTaken ? t("life_bar_change_name") : values === null ? t("life_bar_values") : twin !== null ? t("life_bar_change_value") : t("life_bar_unsaved");
  const save = useMutation({
    mutationFn: async () => {
      if (values === null) {
        return;
      }
      if (draft.base === null) {
        await stock.createShelfLife.call({ ...values, id, name });
      } else {
        await stock.updateShelfLife.call({ ...values, id, name, expected_updated_at: draft.base });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: stock.listShelfLives.key() });
      setTyped(null);
      onSaved(name);
    },
    onError: (error) => {
      setFailure(errorMessage(t, error));
    },
  });
  const cant = same || name === "" || nameTaken || values === null || twin !== null || save.isPending;
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!cant) {
          save.mutate();
        }
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-sm">
        <p className="text-muted-foreground">{t("required_note")}</p>
        <div className="flex flex-col gap-1">
          <label htmlFor={nameId} className="font-medium">
            {t("name_label")}
            <RequiredMark />
          </label>
          <Input id={nameId} className="h-11" autoComplete="off" value={draft.name} aria-invalid={nameTaken} onChange={(event) => { put({ name: event.target.value }); }} />
          {nameTaken ? <p role="alert" className="text-destructive">{t("life_name_taken")}</p> : null}
          <p className="text-muted-foreground">{t("life_name_hint")}</p>
        </div>
        <ShelfLifeFields t={t} draft={draft.values} onChange={(next) => { put({ values: next }); }} />
        {twin === null ? null : (
          <div role="alert" className="flex flex-col items-start gap-1 rounded-lg border border-destructive/50 p-3">
            <p className="font-medium">{t("life_twin_title", { name: twin.name ?? "" })}</p>
            <p>{t("life_twin_body")}</p>
            <Button type="button" variant="outline" className="h-11" onClick={() => { props.onOpen(twin.id); }}>{t("life_open", { name: twin.name ?? "" })}</Button>
          </div>
        )}
        {failure === null ? null : <p role="alert" className="text-destructive">{failure}</p>}
        {current === undefined ? null : <UsedBy t={t} locale={props.locale} products={current.products} />}
        {/* C11. */}
        <p className="border-t pt-4 text-muted-foreground">{t("life_dates_notice")}</p>
      </div>
      <div className="flex items-center gap-3 border-t p-4">
        {current === undefined ? null : <Button type="button" variant="destructive" className="h-11 px-4" onClick={() => { setDeleting(true); }}>{t("life_delete")}</Button>}
        <p className="ms-auto text-muted-foreground">{bar}</p>
        <Button type="submit" className="h-11 px-4" disabled={cant}>{t("life_save")}</Button>
      </div>
      {deleting && current !== undefined ? <Delete {...props} row={current} rows={rest} onKeep={() => { setDeleting(false); }} /> : null}
    </form>
  );
}

/** The products by their names, in that order. */
function useProducts(locale: string, products: readonly FoodId[]): { readonly id: FoodId; readonly name: string }[] | null {
  const api = useCatalogApi();
  const nameOf = useFoodName(locale);
  const foods = useQuery({ ...api.catalog.getFoods.queryOptions({ input: { ids: [...products] } }), enabled: products.length > 0 });
  if (products.length === 0) {
    return [];
  }
  return foods.data === undefined ? null : foods.data.map((view) => ({ id: view.food.id, name: nameOf(view) })).sort((a, b) => a.name.localeCompare(b.name, locale));
}

function UsedBy(props: { t: CatalogMessages; locale: Locale; products: readonly FoodId[] }) {
  const { t } = props;
  const products = useProducts(props.locale, props.products);
  return (
    <div className="flex flex-col gap-1 border-t pt-4">
      <h3 className="font-medium">{props.products.length === 0 ? t("life_used_by_none") : t("life_used_by", { count: props.products.length })}</h3>
      {(products ?? []).map((product) => (
        <a key={product.id} href={`/foods/${product.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4 md:min-h-7"><bdi>{product.name}</bdi></a>
      ))}
      <p className="text-muted-foreground">{t("life_changes_hint")}</p>
    </div>
  );
}

type Instead = "ask" | "own" | "shelf_life";

function Delete(props: {
  t: CatalogMessages;
  locale: Locale;
  stock: Stock;
  row: ShelfLifeListItem;
  /** The others. */
  rows: readonly ShelfLifeListItem[];
  onKeep: () => void;
  onDeleted: (message: string) => void;
}) {
  const { t, stock, row } = props;
  const queryClient = useQueryClient();
  const [how, setHow] = useState<Instead | null>(null);
  const [to, setTo] = useState<ShelfLifeId | "">("");
  const [failure, setFailure] = useState<string | null>(null);
  const count = row.products.length;
  const products = useProducts(props.locale, row.products);
  const other = props.rows.find((candidate) => candidate.id === to);
  const name = row.name ?? "";
  const replace: Exclude<DeleteShelfLifeInput["replace"], undefined> = count === 0 || how === null ? null : how === "shelf_life" ? (other === undefined ? null : { kind: "shelf_life", shelf_life_id: other.id }) : { kind: how };
  const cant = count > 0 && replace === null;
  const remove = useMutation({
    mutationFn: async () => {
      await stock.deleteShelfLife.call({ id: row.id, replace });
    },
    onSuccess: async () => {
      const after = replace === null ? "" : replace.kind === "shelf_life" ? t("life_deleted_other", { count, name: other?.name ?? "" }) : replace.kind === "ask" ? t("life_deleted_ask", { count }) : t("life_deleted_own", { count });
      await queryClient.invalidateQueries({ queryKey: stock.listShelfLives.key() });
      props.onDeleted([t("life_deleted", { name }), after].filter((part) => part !== "").join(" "));
    },
    onError: (error) => {
      setFailure(errorMessage(t, error));
    },
  });
  const option = (value: Instead, label: ReactNode) => (
    <label className="flex min-h-11 items-center gap-2">
      <input type="radio" name="shelf-life-instead" className="size-5" checked={how === value} onChange={() => { setFailure(null); setHow(value); }} />
      {label}
    </label>
  );
  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen) { props.onKeep(); } }}>
      <DialogContent
        closeLabel={t("life_close")}
        onEscapeKeyDown={(event) => {
          // Escape closes the open list of shelf lives first.
          if (event.target instanceof Element && event.target.closest("[aria-expanded=true]") !== null) {
            event.preventDefault();
          }
        }}
        className="flex max-h-[90dvh] flex-col gap-4 overflow-y-auto text-sm">
        <DialogTitle>{t("life_delete_title", { name })}</DialogTitle>
        <DialogDescription>{t(count === 0 ? "life_delete_unused" : "life_delete_used")}</DialogDescription>
        {count === 0 ? null : (
          <>
            <div className="flex flex-col gap-1">
              <p className="font-medium">{t("life_use_it", { count })}</p>
              <ul className="list-disc ps-5">
                {(products ?? []).map((product) => <li key={product.id}><bdi>{product.name}</bdi></li>)}
              </ul>
            </div>
            <fieldset className="flex flex-col gap-1">
              <legend className="font-medium">
                {t("life_instead", { count })}
                <RequiredMark />
              </legend>
              {option("ask", t("life_mode_ask"))}
              {option("own", t("life_instead_own", { count }))}
              {option("shelf_life", t("life_instead_other"))}
              {how === "shelf_life" ? <ShelfLifePicker t={t} rows={props.rows} chosen={to} onChoose={(chosen) => { setFailure(null); setTo(chosen); }} /> : null}
              {how === "own" ? <p className="text-muted-foreground">{describeShelfLife(t, row)}</p> : null}
            </fieldset>
          </>
        )}
        {failure === null ? null : <p role="alert" className="text-destructive">{failure}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="h-11 px-4" onClick={props.onKeep}>{t("life_keep")}</Button>
          <Button type="button" variant="destructive" className="h-11 px-4" disabled={cant || remove.isPending} onClick={() => { remove.mutate(); }}>{t("life_delete_yes", { name })}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
