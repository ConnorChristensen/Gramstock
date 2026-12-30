"use client";
// The one screen that creates a food with everything it needs, and edits it later (B17): kind, name, measure, package size,
// barcode, categories (made in place by typing a name, B16), what the date on the package means and the shelf lives, and "never
// kept in stock". Nothing is reachable only after saving. Rarely needed boxes are folded away, not moved to another step.
// A new name is checked against the foods that already exist before saving (B15); a category with a new product's name is offered
// as its category instead. The dates and "not stocked" belong to stock and
// are left out when stock is not installed. A saved change keeps the form open and says so in the Save button.
import { DEFAULT_DENSITY } from "@gramstock/shared/amounts/density";
import { Check } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { FoodId as FoodIdSchema, newId, type FoodId } from "@gramstock/shared/ids";
import { Alert, AlertDescription, AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { formatAmount } from "@gramstock/shared/format-amount";
import { useCatalogApi, type CatalogApi } from "./api.tsx";
import { CategoryNutrition } from "./category-nutrition.tsx";
import { NutritionFields, useNutritionBoxes, type NutritionWrite } from "./nutrition-fields.tsx";
import { errorMessage } from "./errors.ts";
import {
  barcodeDigits,
  cleanText,
  emptyForm,
  isSavableBarcode,
  MAX_NAME,
  numberText,
  parseSize,
  readForm,
  type FormErrorCode,
  type FormErrors,
  type FormState,
  type Kind,
  parseDensity,
  type ParsedForm,
} from "./food-form-model.ts";
import { changesOf, dropChildren, existingNode, joinCategory, readGraph, removeLink, startGraph, categoriesAbove, type Graph, type GraphNode } from "./food-graph.ts";
import { FoodTree } from "./food-tree.tsx";
import { RequiredMark } from "./required-mark.tsx";
import { changedSinceOpened, newProgress, saveFood, type Origin, type Original, type UsdaOrigin } from "./food-save.ts";
import type { BarcodeLookup } from "@gramstock/shared/barcode-lookup";
import type { FoodSuggestion } from "@gramstock/shared/food-lookup";
import { catalogMessages, type CatalogMessages, type Locale } from "./messages.ts";
import { useFoodName } from "./product-name.ts";
import { pickDraftOf } from "./shelf-life-model.ts";
import { ShelfLifePick } from "./shelf-life-pick.tsx";
import { useShelfLifeSuggestion } from "./shelf-life-suggestion.ts";
import { isOtherPackage, useSameProducts, type Wanted } from "./same-product.ts";

const PAGE = "mx-auto flex w-full max-w-xl flex-col gap-5 p-2 sm:p-4";
/** The form's page is wider than one card, so cards side by side in the tree have room. */
const TREE_PAGE = "mx-auto flex w-full max-w-5xl flex-col gap-4 p-2 pb-28 sm:p-4 sm:pb-28";

/** How long the Save button says that a change was saved. */
const SAVED_MS = 2000;

/** In a panel another screen provides: no heading or links away of its own, and Save stays at the panel's foot. */
const PANEL_PAGE = "flex w-full flex-col gap-4 p-4 pb-0";

/** Which folded boxes are open: kept above the form, so the fresh form after a save looks as it did. */
interface Folds {
  /** Null until it is opened or closed. */
  nutrition: boolean | null;
  rare: boolean;
}

/** The form for a new food, or for the food with this ID. The ID is the route's text, so a wrong one is shown as not found. */
export function FoodForm(props: {
  locale: Locale;
  foodId?: string;
  initialBarcode?: string | undefined;
  lookup?: BarcodeLookup | undefined;
  onBarcodeSaved?: (() => void) | undefined;
  /** Shown under a recipe's dish's name: the way to its recipe. The shell provides it, since the catalog knows nothing of recipes. */
  recipeLink?: ReactNode;
  /** The form is in a panel beside or over another screen, which names it and closes it. */
  embedded?: boolean | undefined;
}) {
  const t = useMemo(() => catalogMessages(props.locale), [props.locale]);
  // A saved change, "add another" and "reload" start the form afresh: a new ID, or the food as it now is.
  const [generation, setGeneration] = useState(0);
  const again = () => { setGeneration((value) => value + 1); };
  // The name of the food whose changes were just saved, while the Save button says so.
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (saved === null) {
      return;
    }
    const timer = setTimeout(() => { setSaved(null); }, SAVED_MS);
    return () => { clearTimeout(timer); };
  }, [saved]);
  // Open when a lookup filled values in, so they are seen and checked against the package.
  const filled = props.lookup?.status === "found" && props.lookup.product.nutrition !== null;
  const [folds, setFolds] = useState<Folds>({ nutrition: filled ? true : null, rare: false });
  const fold = (patch: Partial<Folds>) => { setFolds((current) => ({ ...current, ...patch })); };
  if (props.foodId === undefined) {
    return <FoodFormBody key={generation} t={t} locale={props.locale} embedded={props.embedded === true} original={null} initialBarcode={generation === 0 ? props.initialBarcode : undefined} lookup={generation === 0 ? props.lookup : undefined} onBarcodeSaved={generation === 0 ? props.onBarcodeSaved : undefined} folds={folds} onFold={fold} justSaved={false} onSaved={setSaved} onAgain={again} />;
  }
  const id = FoodIdSchema.safeParse(props.foodId);
  if (!id.success) {
    return <Failed t={t} />;
  }
  return (
    <>
      {/* Outside the form, which starts afresh on a save: a screen reader only hears a change to a region that was already there. */}
      <p role="status" className="sr-only">{saved === null ? "" : t("saved_edit", { name: saved })}</p>
      <EditLoader
        key={generation}
        t={t}
        locale={props.locale}
        id={id.data}
        folds={folds}
        onFold={fold}
        recipeLink={props.recipeLink}
        embedded={props.embedded === true}
        justSaved={saved !== null}
        onSaved={(name) => {
          setSaved(name);
          again();
        }}
        onAgain={again}
      />
    </>
  );
}

/** What the lookup found, said once above the form (D3). A name in another language than the household's is marked as such (L10). */
function LookupNote(props: { t: CatalogMessages; locale: Locale; lookup: BarcodeLookup }) {
  const { t, locale, lookup } = props;
  if (lookup.status !== "found") {
    return (
      <Alert>
        <AlertDescription>{t(lookup.status === "not_found" ? "lookup_not_found" : lookup.reason === "declined" ? "lookup_declined" : "lookup_unavailable")}</AlertDescription>
      </Alert>
    );
  }
  const { name_language: language } = lookup.product;
  const other = lookup.product.name !== null && language !== null && language !== new Intl.Locale(locale).language;
  return (
    <Alert>
      <AlertTitle>{t("lookup_found")}</AlertTitle>
      <AlertDescription>
        <div className="flex flex-col gap-1">
          <p>{t("lookup_found_check")}</p>
          {other ? <p>{t("lookup_other_language", { language: new Intl.DisplayNames([locale], { type: "language", fallback: "code" }).of(language) ?? language })}</p> : null}
        </div>
      </AlertDescription>
    </Alert>
  );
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

/**
 * True from the first time `settled` is, and from then on. The form copies what was read when it opens, so it must not open with a
 * cached answer that is being read again (right after a save it may: the save has just read everything again). Once open, a later
 * read must not take it away.
 */
function useOnceSettled(settled: boolean): boolean {
  const [was, setWas] = useState(settled);
  if (settled && !was) {
    setWas(true);
  }
  return was || settled;
}

/** Reads the food, its categories, barcodes and stock settings, then shows the form with them filled in. */
function EditLoader(props: FormProps & { id: FoodId }) {
  const { t } = props;
  const { catalog, stock } = useCatalogApi();
  const food = useQuery(catalog.getFood.queryOptions({ input: { id: props.id } }));
  const parents = useQuery(catalog.parents.queryOptions({ input: { id: props.id } }));
  const barcodes = useQuery(catalog.listBarcodes.queryOptions({ input: { id: props.id } }));
  // What a category holds is read too, so the cards below it can be shown (a product holds nothing).
  const members = useQuery({ ...catalog.browse.queryOptions({ input: { category_id: props.id } }), enabled: food.data?.kind === "category" });
  const read = useOnceSettled(props.justSaved || (!food.isFetching && !parents.isFetching && !barcodes.isFetching && !members.isFetching));
  // A failed refetch (the connection dropped) must not take the form away from someone typing in it: only a read that never succeeded is a failure.
  if ((food.isError && food.data === undefined) || (parents.isError && parents.data === undefined) || (barcodes.isError && barcodes.data === undefined) || (members.isError && members.data === undefined)) {
    return (
      <Failed
        t={t}
        retry={() => {
          void food.refetch();
          void parents.refetch();
          void barcodes.refetch();
          void members.refetch();
        }}
      />
    );
  }
  if (!read || food.data === undefined || parents.data === undefined || barcodes.data === undefined || (food.data.kind === "category" && members.data === undefined)) {
    return <Loading t={t} />;
  }
  const original = { view: food.data, barcodes: barcodes.data, shelfLife: null, notStocked: false, minimum: null };
  const around = { parentViews: parents.data, memberViews: members.data ?? [] };
  if (stock === null) {
    return <FoodFormBody {...props} original={original} {...around} />;
  }
  return <WithStockSettings {...props} stock={stock} original={original} {...around} />;
}

/** The part of an edit that stock keeps: the food's own shelf-life settings and whether it is never kept in stock. */
function WithStockSettings(props: FormProps & { id: FoodId; stock: NonNullable<CatalogApi["stock"]>; original: Original; parentViews: readonly FoodViewWire[]; memberViews: readonly FoodViewWire[] }) {
  const { t, stock } = props;
  // A category has no shelf life, so none is asked for.
  const isProduct = props.original.view.kind === "product";
  const shelfLife = useQuery({ ...stock.effectiveShelfLife.queryOptions({ input: { food_id: props.id } }), enabled: isProduct });
  const available = useQuery(stock.available.queryOptions({ input: { food_id: props.id } }));
  const minimum = useQuery({ ...stock.keepStocked.queryOptions({ input: { food_id: props.id } }), enabled: !isProduct });
  const read = useOnceSettled(props.justSaved || (!shelfLife.isFetching && !available.isFetching && !minimum.isFetching));
  if ((shelfLife.isError && shelfLife.data === undefined) || (available.isError && available.data === undefined) || (minimum.isError && minimum.data === undefined)) {
    return (
      <Failed
        t={t}
        retry={() => {
          void shelfLife.refetch();
          void available.refetch();
          void minimum.refetch();
        }}
      />
    );
  }
  if (!read || (isProduct && shelfLife.data === undefined) || available.data === undefined || (!isProduct && minimum.data === undefined)) {
    return <Loading t={t} />;
  }
  const original = { ...props.original, shelfLife: shelfLife.data ?? null, notStocked: available.data.status === "not_stocked", minimum: minimum.data ?? null };
  return <FoodFormBody {...props} original={original} />;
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

/** What every layer between the form and its boxes passes down. */
interface FormProps {
  readonly t: CatalogMessages;
  readonly locale: Locale;
  readonly folds: Folds;
  readonly onFold: (patch: Partial<Folds>) => void;
  readonly recipeLink?: ReactNode;
  readonly embedded: boolean;
  /** A change was saved a moment ago. */
  readonly justSaved: boolean;
  readonly onSaved: (name: string) => void;
  readonly onAgain: () => void;
}

interface BodyProps extends FormProps {
  /** The food as it was read, or null for a new one. */
  readonly original: Original | null;
  /** The categories above the food and the foods inside it, as read, for an edit. */
  readonly parentViews?: readonly FoodViewWire[];
  readonly memberViews?: readonly FoodViewWire[];
  /** A barcode to start a new food with (D3: the scan screen found it unknown). */
  readonly initialBarcode?: string | undefined;
  /** What Open Food Facts said about that barcode (D3): a suggestion fills the name, brand and size, and every answer is said above the form. */
  readonly lookup?: BarcodeLookup | undefined;
  /** See `FoodFromBarcode`: taken only when the product saved has the barcode the form opened with. */
  readonly onBarcodeSaved?: (() => void) | undefined;
}

/** The density in g per ml that converts values of the other measure: the one typed, else the categories', else the default (B8a). */
function typedDensity(text: string, inherited: number | null): number {
  const typed = parseDensity(text);
  return typed.ok && typed.value !== null ? typed.value : (inherited ?? DEFAULT_DENSITY / 1000);
}

/** A new food's form, with the barcode it was opened for (if any) already in the barcode box. */
function withBarcode(form: FormState, barcode: string | undefined): FormState {
  return barcode === undefined || barcode.trim() === "" ? form : { ...form, barcode: barcode.trim() };
}

/** A new food's form with what Open Food Facts suggested typed in (D3); the household changes or confirms it. A missing part stays empty: nothing is guessed. */
function withSuggestion(form: FormState, lookup: BarcodeLookup | undefined, locale: Locale): FormState {
  if (lookup?.status !== "found") {
    return form;
  }
  const { name, brand, measure, package_size, nutrition } = lookup.product;
  const packageSize = measure !== null && package_size !== null ? numberText(package_size, locale) : null;
  return {
    ...form,
    name: name ?? form.name,
    brand: brand ?? form.brand,
    // Without a package size to disagree with, the measure is the one the label's values are per 100 of.
    measure: measure ?? nutrition?.per ?? form.measure,
    ...(packageSize === null ? {} : { packageSize }),
  };
}

/** What to remember of a lookup (B13, D3): only for a product saved with the barcode it was looked up by. */
function originOf(lookup: BarcodeLookup | undefined, kind: Kind, parsed: ParsedForm, locale: Locale): Origin | null {
  if (lookup?.status !== "found" || kind !== "product" || parsed.barcode !== lookup.product.barcode) {
    return null;
  }
  const { barcode, name_language, category_tags } = lookup.product;
  return {
    external_id: barcode,
    name_language: name_language === new Intl.Locale(locale).language ? null : name_language,
    source_categories: category_tags,
  };
}

/** B13: which USDA food the values came from, remembered only while some value saved now is still one of its own. */
function usdaOriginOf(picked: FoodSuggestion | null, write: NutritionWrite | null): UsdaOrigin | null {
  if (picked === null || write?.values.some((value) => value.source === "usda_fdc") !== true) {
    return null;
  }
  return { external_id: String(picked.fdc_id), source_categories: picked.category === null ? [] : [picked.category] };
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
    density: numberText(view.food.density_g_per_ml, locale),
    // The one added first (B3): `listBarcodes` answers in that order.
    barcode: original.barcodes[0]?.barcode ?? "",
    shelf: pickDraftOf(shelfLife),
    notStocked: original.notStocked,
    minimum: numberText(original.minimum?.min_amount ?? null, locale),
  };
}

/** The food itself as the middle card of the tree. */
function mainNodeOf(original: Original | null, id: FoodId): GraphNode {
  if (original !== null) {
    return existingNode(original.view);
  }
  return { key: id, kind: "product", existing: false, name: "", originalName: "", dish: false, version: null, measure: "g", packageSize: "", side: null };
}

function FoodFormBody(props: BodyProps) {
  const { t, locale } = props;
  const nameOf = useFoodName(locale);
  // The food as it was when the form opened: its versions are what saving checks against (ERD rule 6.12), so a later read (a live
  // update, J8) must not replace it. `props.original` is the latest read, only compared to this.
  const [original] = useState(props.original);
  // Chosen once, before anything else uses it.
  const [id0] = useState<FoodId>(() => original?.view.food.id ?? newId(FoodIdSchema));
  const editing = original !== null;
  const api = useCatalogApi();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(() => (original === null ? withSuggestion(withBarcode(emptyForm("product"), props.initialBarcode), props.lookup, locale) : stateOf(original, locale)));
  // The cards around the food (B2): the categories above it and the foods inside it, and what changes when the form is saved.
  const [graph, setGraph] = useState<Graph>(() => startGraph(mainNodeOf(original, id0), props.parentViews ?? [], props.memberViews ?? []));
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // The ID is chosen here, once, so saving twice never makes two foods (ERD rule 6.8).
  const [id] = useState<FoodId>(() => id0);
  const [started, setStarted] = useState(false);
  const barcodeId = useId();
  const progress = useRef(newProgress());
  const change = (patch: Partial<FormState>) => { setForm((current) => ({ ...current, ...patch })); };

  // C2a: a new product starts with a suggested shelf life, which follows its categories until the person picks one.
  const [shelfPicked, setShelfPicked] = useState(false);
  const suggested = useShelfLifeSuggestion(api, {
    enabled: original === null && !shelfPicked && form.kind === "product",
    source_categories: props.lookup?.status === "found" ? props.lookup.product.category_tags : [],
    category_ids: graph.links.filter((link) => link.member === id0).map((link) => link.category),
  });
  const shelf = suggested.suggestion === null ? form.shelf : { ...form.shelf, mode: "type" as const, typeId: suggested.suggestion.shelf_life_id };

  const read = readForm({ ...form, shelf });
  // B6, B8: what applies to a food that has no density of its own, as last saved.
  const densities = useQuery({ ...api.catalog.densities.queryOptions({ input: { ids: [id0] } }), enabled: editing });
  const inheritedDensity = densities.data?.[0]?.kind === "inherited" ? densities.data[0].density : null;
  const nutrition = useNutritionBoxes({
    id: id0,
    foodId: original === null ? null : id0,
    kind: form.kind,
    above: categoriesAbove(graph).map(({ category, distance }) => ({ category_id: category, distance })),
    // B3, B5b: a product's own values or a category's defaults. A recipe's dish has its recipe's.
    applies: !(original?.view.kind === "product" && original.view.product.prepared),
    locale,
    justSaved: props.justSaved,
    measure: form.measure,
    suggestion: original === null && props.lookup?.status === "found" ? props.lookup.product.nutrition : null,
    density: typedDensity(form.density, inheritedDensity),
  });
  const nutrients = nutrition.read();
  // I3: a product or category can be tagged; a recipe's dish counts by its recipe.
  const graphErrors = readGraph(graph);
  const errors: FormErrors = read.ok ? {} : read.errors;
  // What was typed wrong is marked at once. A box still to be filled isn't: the line beside Save names it.
  const shown = (field: string): FormErrorCode | null => {
    const error = errors[field] ?? null;
    return error === "name_required" || error === "size_required" ? null : error;
  };

  const foodsQuery = useQuery(api.catalog.listFoods.queryOptions());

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
  // B15: a category with a new product's name is no duplicate of it. It is offered as the product's category instead, and saving
  // waits for a yes or a no. Yes is the line in the tree, so putting the card there or taking it off by hand answers too.
  const namesakes: readonly FoodViewWire[] = form.kind === "product" ? matches.filter((match) => match.kind === "category") : [];
  // B15: what saving would be refused for, asked for the food itself and for the products on the cards. A card has no brand
  // box, so a renamed product is asked with what it has.
  const dishFood = original?.view.kind === "product" && original.view.product.prepared;
  const sizeTyped = parseSize(form.packageSize);
  const typedSize = sizeTyped.ok ? sizeTyped.value : null;
  const wanted: Wanted[] = [];
  if (form.kind === "product" && !dishFood && typed !== "" && typed.length <= MAX_NAME && cleanText(form.brand).length <= MAX_NAME && (form.loose || typedSize !== null)) {
    const brand = cleanText(form.brand);
    wanted.push({ id, name: typed, measure: form.measure, loose: form.loose, brand: form.loose || brand === "" ? null : brand, package_size: form.loose ? null : typedSize });
  }
  const changes = changesOf(graph);
  for (const node of [...changes.created, ...changes.renamed]) {
    const name = cleanText(node.name);
    if (node.kind !== "product" || node.dish || name === "" || name.length > MAX_NAME) {
      continue;
    }
    if (node.existing) {
      const view = foodsQuery.data?.find((food) => food.food.id === node.key);
      if (view?.kind === "product") {
        const { brand, package_size, loose } = view.product;
        wanted.push({ id: node.key, name, measure: view.food.measure, brand, package_size, loose });
      }
    } else {
      const size = parseSize(node.packageSize);
      if (size.ok && size.value !== null) {
        wanted.push({ id: node.key, name, measure: node.measure, brand: null, package_size: size.value, loose: false });
      }
    }
  }
  const same = useSameProducts(api, wanted);
  const sameAsMain = same.found.get(id);
  const sameOnCards = new Map([...same.found].filter(([key]) => key !== id));
  // The same product is said by its own box, and another size or brand is no look-alike.
  const lookAlikes = matches.filter(
    (match) => !namesakes.includes(match) && match.food.id !== sameAsMain?.food.id && !(form.kind === "product" && !form.loose && isOtherPackage(match, form.brand, typedSize, form.measure)),
  );
  const [declined, setDeclined] = useState<ReadonlySet<FoodId>>(new Set());
  const joined = (categoryId: FoodId) => graph.links.some((link) => link.category === categoryId && link.member === id);
  const unanswered = namesakes.some((match) => !joined(match.food.id) && !declined.has(match.food.id));
  const answer = (category: FoodViewWire, join: boolean) => {
    const categoryId = category.food.id;
    setDeclined((current) => new Set(join ? [...current].filter((other) => other !== categoryId) : [...current, categoryId]));
    setGraph((current) => (join ? joinCategory(current, id, category) : removeLink(current, { category: categoryId, member: id })));
  };
  const blockedByMatches = unanswered || (lookAlikes.length > 0 && different !== typed);

  const shelfLives = useQuery(api.stock === null ? { queryKey: ["no-shelf-lives"], queryFn: () => [] } : api.stock.listShelfLives.queryOptions());
  // B3: whose the barcode typed is, asked as soon as it could be saved.
  const code = form.kind === "product" ? barcodeDigits(form.barcode) : "";
  const savableCode = isSavableBarcode(code);
  const found = useQuery({ ...api.catalog.findByBarcode.queryOptions({ input: { barcode: code } }), enabled: savableCode });
  const owner = savableCode && found.data !== undefined && found.data !== null && found.data.product.food.id !== id ? found.data.product : null;
  const findingOwner = savableCode && found.isPending;
  const categoryName = (categoryId: FoodId) => {
    const found = foodsQuery.data?.find((view) => view.food.id === categoryId);
    return found === undefined ? "…" : nameOf(found);
  };
  const densityText = (value: number) => numberText(value, locale);
  // C2a: where the suggested shelf life is from.
  const suggestion = suggested.suggestion;
  /** The first two names of the products it is copied from, and how many more there are. */
  const namesOf = (ids: readonly FoodId[]) => {
    const names = [...new Set((foodsQuery.data ?? []).filter((view) => ids.includes(view.food.id)).map((view) => view.food.name))].sort((a, b) => a.localeCompare(b, locale));
    const more = names.length > 2 ? [t("life_suggested_more", { count: names.length - 2 })] : [];
    return names.length === 0 ? null : new Intl.ListFormat(locale).format([...names.slice(0, 2), ...more]);
  };
  const likeNames = suggestion?.from === "source" ? namesOf(suggestion.product_ids) : null;
  const shelfNote =
    suggestion === null
      ? null
      : suggestion.from === "category"
        ? t("life_suggested_category", { name: categoryName(suggestion.category_id) })
        : likeNames === null
          ? null
          : t("life_suggested_source", { names: likeNames });
  const applies = densities.data?.[0];
  const densityNote =
    form.density.trim() !== "" || applies === undefined
      ? null
      : applies.kind === "inherited"
        ? t("density_inherited", { name: categoryName(applies.from), value: densityText(applies.density) })
        : applies.kind === "conflict"
          ? t("density_conflict", { values: new Intl.ListFormat(locale).format(applies.candidates.map((candidate) => t("density_of", { name: categoryName(candidate.category_id), value: densityText(candidate.density) }))) })
          : null;
  const save = useMutation({
    mutationFn: async () => {
      if (!read.ok) {
        return;
      }
      // Saving settles the pick: a retry sends the same one.
      setForm((current) => ({ ...current, shelf }));
      setShelfPicked(true);
      await saveFood(
        api,
        { id, kind: form.kind, measure: form.measure, loose: form.loose, form: read.value, changes, nutrition: nutrients.write, origin: originOf(props.lookup, form.kind, read.value, locale), usda: usdaOriginOf(nutrition.picked, nutrients.write), original },
        progress.current,
      );
    },
    onSuccess: async () => {
      setFailure(null);
      await queryClient.invalidateQueries();
      // A change keeps the person on the form, which starts afresh from what was read just now; a new food is confirmed instead.
      const scanned = props.initialBarcode?.trim();
      if (editing) {
        props.onSaved(cleanText(form.name));
      } else if (props.onBarcodeSaved !== undefined && form.kind === "product" && read.ok && read.value.barcode === scanned) {
        props.onBarcodeSaved();
      } else {
        setSaved(typed);
      }
    },
    onError: (error) => {
      // A refusal can be news (another screen made the same product just now): ask again, so the form can say it.
      void queryClient.invalidateQueries({ queryKey: api.catalog.findSameProduct.key() });
      setStarted(progress.current.foodSaved);
      setFailure(errorMessage(t, error));
    },
  });

  // B18: deleting archives the food, after one confirmation that says what stays.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleted, setDeleted] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: async () => {
      if (original !== null) {
        await api.catalog.archiveFood.call({ id });
      }
    },
    onSuccess: async () => {
      setDeleted(original === null ? "" : nameOf(original.view));
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      setConfirmingDelete(false);
      setFailure(errorMessage(t, error));
    },
  });

  if (deleted !== null) {
    return (
      <section className={PAGE}>
        <Alert>
          <AlertDescription>{t("deleted", { name: deleted })}</AlertDescription>
        </Alert>
        {props.embedded ? null : <a href="/foods" className="inline-flex h-11 items-center px-2 text-sm underline">{t("back_to_foods")}</a>}
      </section>
    );
  }
  if (original !== null && original.view.food.archived_at !== null) {
    return (
      <section className={PAGE}>
        <Alert>
          <AlertDescription>{t("already_deleted")}</AlertDescription>
        </Alert>
        {props.embedded ? null : <a href="/foods" className="inline-flex h-11 items-center px-2 text-sm underline">{t("back_to_foods")}</a>}
      </section>
    );
  }

  if (saved !== null) {
    return (
      <section className={PAGE}>
        <Alert>
          <AlertDescription>{t("saved_create", { name: saved })}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11 px-4" onClick={props.onAgain}>{t("another")}</Button>
          <a href="/stock" className="inline-flex h-11 items-center px-2 text-sm underline">{t("back_to_stock")}</a>
        </div>
      </section>
    );
  }

  const product = form.kind === "product";
  const packaged = product && !form.loose;
  // A recipe's dish (E1): its recipe renames and deletes it, so the form does neither.
  const dish = original?.view.kind === "product" && original.view.product.prepared;
  /** B20: which special category is being edited. */
  const special = original?.view.food.special ?? null;
  const unit = form.measure === "g" ? t("unit_g") : t("unit_ml");
  const stock = api.stock !== null;
  // The line beside Save: the first thing that is missing. Save is off while there is one.
  const missing =
    errors["name"] !== undefined
      ? t("missing_name")
      : errors["brand"] !== undefined
        ? t("missing_brand")
        : sameAsMain !== undefined || sameOnCards.size > 0
          ? t("missing_same")
          : errors["size"] !== undefined
          ? t("missing_size")
          : errors["barcode"] !== undefined || owner !== null
            ? t("missing_barcode")
            : errors["density"] !== undefined
              ? t("missing_density")
              : errors["shelf"] !== undefined
                ? t("missing_shelf_life")
                : Object.keys(nutrients.errors).length > 0
                  ? t("missing_nutrition")
                  : Object.keys(graphErrors).length > 0
                    ? t("missing_cards")
                    : blockedByMatches
                      ? t("missing_answer")
                      : null;
  const bar = missing ?? (editing ? null : t("not_saved_yet"));
  const blocked = missing !== null || checking || findingOwner || same.checking || suggested.pending;
  const send = () => {
    setFailure(null);
    if (!blocked) {
      save.mutate();
    }
  };
  // B3: what a scan of the barcode typed does, or what is wrong with it.
  const barcodeWrong = owner !== null ? t("barcode_owned", { name: nameOf(owner) }) : code !== "" && !savableCode ? t("error_barcode_invalid") : null;
  const barcodeSays =
    barcodeWrong ??
    (code === ""
      ? t("barcode_empty")
      : !stock
        ? null
        : form.loose
          ? t("barcode_scan_asks")
          : sizeTyped.ok && sizeTyped.value !== null
            ? t("barcode_scan_adds", { amount: formatAmount(sizeTyped.value, form.measure, locale) })
            : t("barcode_needs_size"));

  // J8: someone else changed the food while this form was open. Saving would be refused, so say so now, and offer to start again.
  // This form's own save is not someone else's change.
  const changedElsewhere = !started && !save.isPending && !save.isSuccess && original !== null && props.original !== null && (changedSinceOpened(original, props.original) || nutrition.changedElsewhere);
  const alerts = (
    <>
      {original === null && props.lookup !== undefined ? <LookupNote t={t} locale={locale} lookup={props.lookup} /> : null}
      {changedElsewhere ? (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p>{t("changed_since_opened")}</p>
              <div>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={props.onAgain}>{t("reload")}</Button>
              </div>
            </div>
          </AlertDescription>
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
    </>
  );
  const nutritionFields = (
    <NutritionFields
      t={t}
      boxes={nutrition}
      measure={form.measure}
      locale={locale}
      errors={nutrients.errors}
      open={props.folds.nutrition}
      onToggle={(open) => { props.onFold({ nutrition: open }); }}
      searchFor={form.kind === "category" || form.loose ? typed : null}
      nameOf={(food) => {
        const view = foodsQuery.data?.find((each) => each.food.id === food);
        return view === undefined ? "…" : nameOf(view);
      }}
    />
  );
  const mainCard = (
    <div className="flex flex-col gap-5">
      {editing ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="font-medium">{t("kind_legend")}</legend>
          <Choice name="kind" checked={product} label={t("kind_product")} hint={t("kind_product_hint")} onSelect={() => { change({ kind: "product" satisfies Kind }); setGraph((current) => dropChildren(current, id)); }} />
          <Choice name="kind" checked={!product} label={t("kind_category")} hint={t("kind_category_hint")} onSelect={() => {
            change({ kind: "category" satisfies Kind, loose: false });
            setGraph((current) => namesakes.reduce((next, match) => removeLink(next, { category: match.food.id, member: id }), current));
          }} />
        </fieldset>
      )}

      {dish ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">{t("name_label")}</p>
          <p className="text-base">{form.name}</p>
          <p className="text-sm text-muted-foreground">{t("name_dish_hint")}</p>
          {props.recipeLink}
        </div>
      ) : (
        <Field required label={t("name_label")} hint={t(product ? "name_hint_product" : "name_hint_category")} error={fieldError(t, shown("name"))}>
          <Input value={form.name} autoFocus={!editing} aria-required="true" aria-invalid={shown("name") !== null} onChange={(event) => { change({ name: event.target.value }); }} />
        </Field>
      )}

      {special === null ? null : (
        <Alert>
          <AlertTitle>{t("special_title")}</AlertTitle>
          <AlertDescription>{t(special === "fruit" ? "special_fruit" : "special_vegetable")}</AlertDescription>
        </Alert>
      )}

      {namesakes.map((match) => (
        <Alert key={match.food.id}>
          <AlertDescription>
            <fieldset className="flex flex-col gap-2">
              <legend className="font-medium">{t("namesake_title", { name: nameOf(match) })}</legend>
              <p>{t("categories_hint")}</p>
              <a href={`/foods/${match.food.id}`} className="underline">{t("duplicates_open", { name: nameOf(match) })}</a>
              <Choice name={`namesake-${match.food.id}`} checked={joined(match.food.id)} label={t("namesake_join")} hint={null} onSelect={() => { answer(match, true); }} />
              <Choice name={`namesake-${match.food.id}`} checked={!joined(match.food.id) && declined.has(match.food.id)} label={t("namesake_decline")} hint={null} onSelect={() => { answer(match, false); }} />
            </fieldset>
          </AlertDescription>
        </Alert>
      ))}

      {lookAlikes.length === 0 ? null : (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p className="font-medium">{t("duplicates_title")}</p>
              <p>{t("duplicates_body")}</p>
              <ul className="flex flex-col gap-1">
                {lookAlikes.map((match) => (
                  <li key={match.food.id}>
                    <a href={`/foods/${match.food.id}`} className="underline" aria-label={t("duplicates_open", { name: nameOf(match) })}>{nameOf(match)}</a>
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

      {product || api.stock === null ? null : (
        <Field label={t("minimum_label")} hint={t("minimum_hint")} error={fieldError(t, shown("minimum"))}>
          <span className="relative block">
            <Input inputMode="decimal" className="pe-8 text-end tabular-nums" value={form.minimum} placeholder={t("minimum_none")} aria-invalid={shown("minimum") !== null} onChange={(event) => { change({ minimum: event.target.value }); }} />
            <span aria-hidden="true" className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 font-normal text-muted-foreground">{unit}</span>
          </span>
        </Field>
      )}

      {product ? (
        <>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-5" checked={form.loose} onChange={(event) => { change({ loose: event.target.checked }); }} />
            {t("loose_label")}
          </label>
          {packaged ? (
            <>
              <Field label={t("brand_label")} hint={t("brand_hint")} error={fieldError(t, shown("brand"))}>
                <Input value={form.brand} aria-invalid={shown("brand") !== null} onChange={(event) => { change({ brand: event.target.value }); }} />
              </Field>
              <Field required label={t("size_label", { unit })} hint={t("size_hint")} error={fieldError(t, shown("size"))}>
                <Input inputMode="decimal" value={form.packageSize} aria-required="true" aria-invalid={shown("size") !== null} onChange={(event) => { change({ packageSize: event.target.value }); }} />
              </Field>
            </>
          ) : null}
          {sameAsMain === undefined ? null : (
            <Alert variant="destructive" className="border-destructive">
              <AlertTitle>{t("same_title")}</AlertTitle>
              <AlertDescription>
                <div className="flex flex-col gap-1 text-foreground">
                  <p>{t(form.loose ? "same_body_loose" : "same_body")}</p>
                  <a href={`/foods/${sameAsMain.food.id}`} className="font-medium underline">{t("same_open", { name: nameOf(sameAsMain) })}</a>
                </div>
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-1 text-sm font-medium">
            <label htmlFor={barcodeId}>{t("barcode_label")}</label>
            <Input id={barcodeId} inputMode="numeric" autoComplete="off" value={form.barcode} aria-invalid={barcodeWrong !== null} aria-describedby={`${barcodeId}-says`} onChange={(event) => { change({ barcode: event.target.value }); }} />
            <span id={`${barcodeId}-says`} aria-live="polite" className={`font-normal ${barcodeWrong === null ? "text-muted-foreground" : "text-destructive"}`}>{barcodeSays}</span>
          </div>
        </>
      ) : null}

      {product ? nutritionFields : null}

      {api.stock !== null && product ? <ShelfLifePick t={t} stock={api.stock} draft={shelf} shelfLives={shelfLives.data} note={shelfNote} onChange={(picked) => { setShelfPicked(true); change({ shelf: picked }); }} /> : null}

      {/* Open while its box is wrong, so the message is in sight. */}
      <details className="rounded-md border p-3" open={props.folds.rare || shown("density") !== null} onToggle={(event) => { props.onFold({ rare: event.currentTarget.open }); }}>
        <summary className="min-h-8 cursor-pointer font-medium">{t("rare_more")}</summary>
        <div className="mt-3 flex flex-col gap-3">
          <Field label={t("density_label")} hint={densityNote ?? t("density_hint")} error={fieldError(t, shown("density"))}>
            <Input inputMode="decimal" value={form.density} placeholder={densityText(inheritedDensity ?? DEFAULT_DENSITY / 1000)} aria-invalid={shown("density") !== null} onChange={(event) => { change({ density: event.target.value }); }} />
          </Field>
          {stock ? (
            <label className="flex min-h-11 items-start gap-2 text-sm font-medium">
              <input type="checkbox" className="mt-0.5 size-5" checked={form.notStocked} onChange={(event) => { change({ notStocked: event.target.checked }); }} />
              <span className="flex flex-col gap-1">
                {t("not_stocked_label")}
                <span className="font-normal text-muted-foreground">{t("not_stocked_hint")}</span>
              </span>
            </label>
          ) : null}
        </div>
      </details>

      {product ? null : nutritionFields}

      {original?.view.kind === "category" ? <CategoryNutrition t={t} locale={locale} foodId={id0} measure={form.measure} foods={foodsQuery.data} /> : null}
    </div>
  );
  return (
    <form
      className={props.embedded ? PANEL_PAGE : TREE_PAGE}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      {props.embedded ? null : (
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">{t(editing ? "title_edit" : "title_create")}</h1>
          <a href="/stock" className="text-sm underline">{t("back_to_stock")}</a>
        </div>
      )}
      <p className="text-sm text-muted-foreground">{t("required_note")}</p>
      {alerts}
      <FoodTree t={t} locale={locale} graph={graph} update={setGraph} mainCard={mainCard} mainName={form.name} mainIsProduct={product} measure={form.measure} foods={foodsQuery.data} errors={graphErrors} same={sameOnCards} />
      {editing && !dish && special === null ? (
        confirmingDelete ? (
          <div role="alertdialog" aria-labelledby="delete-title" className="flex flex-col gap-2 rounded-md border border-destructive p-3">
            <p id="delete-title" className="font-medium">{t("delete_confirm_title", { name: nameOf(original.view) })}</p>
            <p className="text-sm text-muted-foreground">{t("delete_confirm_body")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" className="h-11 px-4" disabled={remove.isPending} onClick={() => { remove.mutate(); }}>
                {remove.isPending ? t("deleting") : t("delete_confirm", { name: nameOf(original.view) })}
              </Button>
              <Button type="button" variant="outline" className="h-11 px-4" disabled={remove.isPending} onClick={() => { setConfirmingDelete(false); }}>{t("delete_cancel")}</Button>
            </div>
          </div>
        ) : (
          <div>
            <Button type="button" variant="outline" className="h-11 px-4 text-destructive" onClick={() => { setConfirmingDelete(true); }}>{t("delete_food")}</Button>
          </div>
        )
      ) : null}
      <div className={props.embedded ? "sticky bottom-0 z-30 -mx-4 flex items-center justify-end gap-3 border-t bg-background p-3" : "fixed bottom-18 end-4 z-30 flex max-w-[calc(100vw-2rem)] items-center gap-3 md:bottom-4"}>
        <p aria-live="polite" className={bar === null ? "sr-only" : props.embedded ? "me-auto text-sm text-muted-foreground" : "rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm"}>{bar}</p>
        <Button type="submit" size="lg" className="h-12 px-6 shadow-lg" disabled={save.isPending || blocked}>
          {props.justSaved && !save.isPending ? (
            <span className="flex items-center gap-2 animate-in fade-in zoom-in-50 duration-300 motion-reduce:animate-none">
              <Check aria-hidden="true" className="size-5" />
              {t("saved_button")}
            </span>
          ) : (
            t(save.isPending ? "saving" : editing ? "save_edit" : "save_create")
          )}
        </Button>
      </div>
    </form>
  );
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
    case "density_invalid":
      return t("error_density_invalid");
    case "minimum_invalid":
      return t("error_size_invalid");
    case "minimum_not_stocked":
      return t("error_minimum_not_stocked");
    case "size_required":
      return t("error_size_required");
    case "barcode_invalid":
      return t("error_barcode_invalid");
    case "shelf_invalid":
      // Said by the boxes themselves.
      return null;
    case "slot_empty":
      return t("error_slot_empty");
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
function Field(props: { required?: boolean; label: string; hint: string | null; error: string | null; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      <span>
        {props.label}
        {props.required === true ? <RequiredMark /> : null}
      </span>
      {props.children}
      {props.hint === null ? null : <span className="font-normal text-muted-foreground">{props.hint}</span>}
      <FieldError text={props.error} />
    </label>
  );
}

function FieldError(props: { text: string | null }) {
  return props.text === null ? null : <span role="alert" className="text-sm font-normal text-destructive">{props.text}</span>;
}
