"use client";
// The food's family tree on the form (B2, B10, B16): the food is a card in the middle; a plus on top of it adds a category above, a plus
// under it adds a food inside it, and each new card can grow the same way. A card is joined to the one it hangs from by a line. A new
// card is empty: it takes a choice of an existing food, or the name of a new one made in place. Nothing is sent until the form is saved.
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import { exactFirst, foldText } from "@gramstock/shared/text";
import { Badge } from "@gramstock/ui/components/badge";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { useCatalogApi } from "./api.tsx";
import { RequiredMark } from "./required-mark.tsx";
import { cleanText, MAX_NAME, type FormErrorCode } from "./food-form-model.ts";
import {
  addChildSlot,
  addParentSlot,
  childrenOf,
  chooseExisting,
  chooseNew,
  existingNode,
  mergeParents,
  newNode,
  parentsOf,
  removeLink,
  renameNode,
  replaceCard,
  setNodeFields,
  takenFor,
  type Direction,
  type Graph,
  type GraphNode,
  type Link,
} from "./food-graph.ts";
import type { CatalogMessages } from "./messages.ts";
import { useFoodName } from "./product-name.ts";

/** The most foods offered at once in a card's picker: past it, the person types more. */
const MOST_LISTED = 6;
const LINE = "bg-border";
/** The space a joining line takes between two rows of cards. */
const GAP = "h-8";

export interface TreeProps {
  readonly t: CatalogMessages;
  readonly locale: string;
  readonly graph: Graph;
  readonly update: (change: (graph: Graph) => Graph) => void;
  /** The form of the food itself, shown as the middle card. */
  readonly mainCard: ReactNode;
  readonly mainName: string;
  /** A product holds nothing, so its plus underneath is greyed out. */
  readonly mainIsProduct: boolean;
  readonly measure: Measure;
  /** Every food that is not archived, for the cards' pickers; undefined while it loads. */
  readonly foods: readonly FoodViewWire[] | undefined;
  /** Problems found on the cards, by card (see `readGraph`); as they are now. */
  readonly errors: Readonly<Record<string, FormErrorCode>>;
  /** B15: the cards of a product there is already, with that product. */
  readonly same: ReadonlyMap<FoodId, FoodViewWire>;
}

export function FoodTree(props: TreeProps) {
  const { graph, t } = props;
  const main = props.mainName.trim() === "" ? t("unnamed_food") : props.mainName.trim();
  // The middle card is sized by the room the tree has (`@container`), not the window: the form may be in a panel.
  return (
    <div className="@container overflow-x-auto">
      <div className="mx-auto flex w-max min-w-full flex-col items-center py-2">
        <Above {...props} of={graph.main} seen={[graph.main]} />
        <CardFrame
          wide
          top={<PlusButton label={t("add_parent", { name: main })} onClick={() => { props.update((current) => addParentSlot(current, graph.main, props.measure)); }} />}
          bottom={<ChildPlus t={t} product={props.mainIsProduct} label={t("add_child", { name: main })} onClick={() => { props.update((current) => addChildSlot(current, graph.main, props.measure)); }} />}
        >
          {props.mainCard}
        </CardFrame>
        <Below {...props} of={graph.main} seen={[graph.main]} />
      </div>
    </div>
  );
}

/** The categories above a card, each with its own above it, joined to the card below by lines. */
function Above(props: TreeProps & { of: FoodId; seen: readonly FoodId[] }) {
  const parents = parentsOf(props.graph, props.of).filter((parent) => !props.seen.includes(parent.key));
  if (parents.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col items-center">
      <div className="flex justify-center">
        {parents.map((parent, index) => (
          <div key={parent.key} className="relative flex flex-col items-center px-3 pb-8">
            <Above {...props} of={parent.key} seen={[...props.seen, parent.key]} />
            <NodeCard {...props} node={parent} link={{ category: parent.key, member: props.of }} direction="up" />
            <div className={`absolute bottom-0 start-1/2 w-px ${GAP} ${LINE}`} />
            <Bar index={index} count={parents.length} edge="bottom-0" />
          </div>
        ))}
      </div>
      <div className={`w-px ${GAP} ${LINE}`} />
    </div>
  );
}

/** The foods inside a card, each with its own below it. */
function Below(props: TreeProps & { of: FoodId; seen: readonly FoodId[] }) {
  const children = childrenOf(props.graph, props.of).filter((child) => !props.seen.includes(child.key));
  if (children.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col items-center">
      <div className={`w-px ${GAP} ${LINE}`} />
      <div className="flex justify-center">
        {children.map((child, index) => (
          <div key={child.key} className="relative flex flex-col items-center px-3 pt-8">
            <div className={`absolute top-0 start-1/2 w-px ${GAP} ${LINE}`} />
            <Bar index={index} count={children.length} edge="top-0" />
            <NodeCard {...props} node={child} link={{ category: props.of, member: child.key }} direction="down" />
            <Below {...props} of={child.key} seen={[...props.seen, child.key]} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The horizontal line that joins side-by-side cards: from the middle of the first to the middle of the last. */
function Bar(props: { index: number; count: number; edge: "top-0" | "bottom-0" }) {
  if (props.count === 1) {
    return null;
  }
  const span = props.index === 0 ? "start-1/2 end-0" : props.index === props.count - 1 ? "start-0 end-1/2" : "inset-x-0";
  return <div className={`absolute h-px ${LINE} ${props.edge} ${span}`} />;
}

/** A card with the plus buttons that sit half over its top and bottom edge, in the middle. */
/** `flush` is the edge a joining line ends on: it has no margin, so the line touches the card. */
function CardFrame(props: { wide?: boolean; flush?: "top" | "bottom"; top?: ReactNode; bottom?: ReactNode; children: ReactNode }) {
  return (
    <div className={`relative ${props.flush === "top" ? "mb-4" : props.flush === "bottom" ? "mt-4" : "my-4"} rounded-xl border bg-card p-4 text-card-foreground shadow-sm ${props.wide === true ? "w-[min(36rem,100cqw)]" : "w-72"}`}>
      {props.top === undefined ? null : <div className="absolute start-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2">{props.top}</div>}
      {props.children}
      {props.bottom === undefined ? null : <div className="absolute start-1/2 bottom-0 z-10 -translate-x-1/2 translate-y-1/2 rtl:translate-x-1/2">{props.bottom}</div>}
    </div>
  );
}

function PlusButton(props: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="icon" className="size-8 rounded-full bg-background" aria-label={props.label} onClick={props.onClick}>
      <Plus aria-hidden="true" />
    </Button>
  );
}

/** The plus under a card. A product can't hold anything, so there it is greyed out and says why when hovered. */
function ChildPlus(props: { t: CatalogMessages; product: boolean; label: string; onClick: () => void }) {
  if (!props.product) {
    return <PlusButton label={props.label} onClick={props.onClick} />;
  }
  return (
    <span title={props.t("child_plus_product")} className="inline-flex cursor-not-allowed">
      <Button type="button" variant="outline" size="icon" className="pointer-events-none size-8 rounded-full bg-background opacity-40" aria-label={props.label} aria-disabled="true" tabIndex={-1}>
        <Plus aria-hidden="true" />
      </Button>
    </span>
  );
}

/** A card other than the food itself: an empty one to fill, or a food that can be renamed and, for a category, grown further. */
function NodeCard(props: TreeProps & { node: GraphNode; link: Link; direction: Direction }) {
  const { t, node, graph, link, direction } = props;
  // While true, the card shows the picker for the food that takes its place; nothing changes until one is chosen.
  const [changing, setChanging] = useState(false);
  const label = node.name.trim() === "" ? t("unnamed_food") : node.name.trim();
  const remove = (
    <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t("card_remove", { name: label })} onClick={() => { props.update((current) => removeLink(current, props.link)); }}>
      <X aria-hidden="true" />
    </Button>
  );
  const top = props.direction === "up" ? <PlusButton label={t("add_parent", { name: label })} onClick={() => { props.update((current) => addParentSlot(current, node.key, node.measure)); }} /> : undefined;
  const bottom =
    props.direction === "down" && node.kind !== "slot" ? (
      <ChildPlus t={t} product={node.kind === "product"} label={t("add_child", { name: label })} onClick={() => { props.update((current) => addChildSlot(current, node.key, node.measure)); }} />
    ) : undefined;
  return (
    <CardFrame flush={props.direction === "down" ? "top" : "bottom"} top={top} bottom={bottom}>
      {node.existing && props.direction === "up" && !graph.loaded.includes(node.key) ? <LoadParents nodeKey={node.key} update={props.update} /> : null}
      {node.kind === "slot" ? (
        <FoodPicker
          {...props}
          parent={node.side === "parent"}
          taken={new Set(graph.nodes.map((other) => other.key))}
          close={remove}
          error={props.errors[node.key] ?? null}
          onExisting={(view) => { props.update((current) => chooseExisting(current, node.key, view)); }}
          onNew={(kind, name) => { props.update((current) => chooseNew(current, node.key, kind, name)); }}
        />
      ) : changing ? (
        <FoodPicker
          {...props}
          parent={direction === "up"}
          taken={takenFor(graph, link, direction)}
          close={
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t("card_keep", { name: label })} onClick={() => { setChanging(false); }}>
              <X aria-hidden="true" />
            </Button>
          }
          error={null}
          onExisting={(view) => { props.update((current) => replaceCard(current, link, direction, existingNode(view))); }}
          onNew={(kind, name) => { props.update((current) => replaceCard(current, link, direction, newNode(kind, name, node.measure))); }}
        />
      ) : (
        <FoodCard {...props} remove={remove} onChangeFood={() => { setChanging(true); }} />
      )}
    </CardFrame>
  );
}

/** Reads a card's own parents once, so the tree above it appears. */
function LoadParents(props: { nodeKey: FoodId; update: TreeProps["update"] }) {
  const { catalog } = useCatalogApi();
  const parents = useQuery(catalog.parents.queryOptions({ input: { id: props.nodeKey } }));
  const { update, nodeKey } = props;
  useEffect(() => {
    // A card takes its parents once, so not the cached answer while it is being read again.
    if (parents.data !== undefined && !parents.isFetching) {
      const views = parents.data;
      update((current) => mergeParents(current, nodeKey, views));
    }
  }, [parents.data, parents.isFetching, update, nodeKey]);
  return null;
}

function FoodCard(props: TreeProps & { node: GraphNode; remove: ReactNode; onChangeFood: () => void }) {
  const { t, node } = props;
  const error = props.errors[node.key] ?? null;
  const sizeError = props.errors[`size:${node.key}`] ?? null;
  const product = node.kind === "product";
  const same = props.same.get(node.key);
  const nameOf = useFoodName(props.locale);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{t(product ? "kind_product" : "kind_category")}</Badge>
          {node.existing ? null : <Badge variant="outline">{t("categories_new_badge")}</Badge>}
        </div>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" aria-label={t("card_change", { name: node.name.trim() === "" ? t("unnamed_food") : node.name.trim() })} onClick={props.onChangeFood}>
            {t("card_change_short")}
          </Button>
          {node.existing ? <a href={`/foods/${node.key}`} className="text-sm underline" aria-label={t("card_open", { name: node.originalName })}>{t("card_open_short")}</a> : null}
          {props.remove}
        </div>
      </div>
      {node.dish ? (
        <p className="font-medium">{node.name}</p>
      ) : (
        <label className="flex flex-col gap-1 text-sm font-medium">
          <span>
            {t("name_label")}
            <RequiredMark />
          </span>
          <Input className="h-11" aria-required="true" value={node.name} aria-invalid={error !== null} onChange={(event) => { props.update((current) => renameNode(current, node.key, event.target.value)); }} />
          {error === null ? null : <span role="alert" className="text-sm font-normal text-destructive">{cardError(t, error)}</span>}
        </label>
      )}
      {node.existing || !product ? null : (
        <>
          <fieldset className="flex gap-4">
            <legend className="sr-only">{t("measure_legend")}</legend>
            {(["g", "ml"] as const).map((measure) => (
              <label key={measure} className="flex min-h-11 items-center gap-2 text-sm font-medium">
                <input type="radio" name={`measure-${node.key}`} className="size-5" checked={node.measure === measure} onChange={() => { props.update((current) => setNodeFields(current, node.key, { measure })); }} />
                {t(measure === "g" ? "measure_g" : "measure_ml")}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-sm font-medium">
            <span>
              {t("size_label", { unit: t(node.measure === "g" ? "unit_g" : "unit_ml") })}
              <RequiredMark />
            </span>
            <Input className="h-11" inputMode="decimal" aria-required="true" value={node.packageSize} aria-invalid={sizeError !== null} onChange={(event) => { props.update((current) => setNodeFields(current, node.key, { packageSize: event.target.value })); }} />
            {sizeError === null ? null : <span role="alert" className="text-sm font-normal text-destructive">{cardError(t, sizeError)}</span>}
          </label>
        </>
      )}
      {same === undefined ? null : (
        <p role="alert" className="text-sm text-destructive">
          {t("error_product_exists")} <a href={`/foods/${same.food.id}`} className="underline">{t("same_open", { name: nameOf(same) })}</a>
        </p>
      )}
    </div>
  );
}

function cardError(t: CatalogMessages, code: FormErrorCode): string {
  switch (code) {
    case "slot_empty":
      return t("error_slot_empty");
    case "name_too_long":
      return t("error_name_too_long", { max: MAX_NAME });
    case "size_invalid":
      return t("error_size_invalid");
    case "size_required":
      return t("error_size_required");
    case "name_required":
    case "brand_too_long":
    case "barcode_invalid":
    case "shelf_invalid":
    case "density_invalid":
    case "minimum_invalid":
    case "minimum_not_stocked":
      return t("error_name_required");
  }
}

/**
 * What an empty card, or a card being changed, shows: search the foods that exist, or name a new one (B16). A card above takes
 * categories; a card inside takes any food.
 */
function FoodPicker(props: TreeProps & {
  parent: boolean;
  /** Foods not offered. */
  taken: ReadonlySet<FoodId>;
  /** The × that removes the empty card, or keeps the food as it was. */
  close: ReactNode;
  error: FormErrorCode | null;
  onExisting: (view: FoodViewWire) => void;
  onNew: (kind: "category" | "product", name: string) => void;
}) {
  const { t, parent, error } = props;
  const nameOf = useFoodName(props.locale);
  const [text, setText] = useState("");
  const wanted = foldText(cleanText(text));
  const offered = (props.foods ?? []).filter((view) => !props.taken.has(view.food.id) && (!parent || view.kind === "category"));
  const matches = wanted === "" ? [] : exactFirst(offered.filter((view) => foldText(view.food.name).includes(wanted)), wanted, (view) => [view.food.name]);
  // A name that already exists is picked, not made again. A category may share a product's name ("Nutella" holding the jars of
  // Nutella), so only categories stand in the way of making one.
  const named = [
    ...(props.foods ?? []).map((view) => ({ kind: view.kind, name: view.food.name })),
    ...props.graph.nodes,
  ].filter((food) => foldText(food.name) === wanted);
  const exists = named.length > 0;
  const categoryExists = named.some((food) => food.kind === "category");
  const nameOk = cleanText(text).length >= 1 && cleanText(text).length <= MAX_NAME;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{t(parent ? "slot_parent_title" : "slot_child_title")}</p>
        {props.close}
      </div>
      <p className="text-sm text-muted-foreground">{t("categories_hint")}</p>
      <Input
        type="search"
        className="h-11"
        autoFocus
        value={text}
        aria-label={t(parent ? "categories_search_label" : "child_search_label")}
        placeholder={t(parent ? "categories_search_placeholder" : "child_search_placeholder")}
        disabled={props.foods === undefined}
        onChange={(event) => { setText(event.target.value); }}
      />
      {error === null ? null : <span role="alert" className="text-sm text-destructive">{cardError(t, error)}</span>}
      {wanted === "" ? null : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-md border">
          {matches.slice(0, MOST_LISTED).map((view) => (
            <li key={view.food.id}>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start hover:bg-muted" onClick={() => { props.onExisting(view); }}>
                <span>{nameOf(view)}</span>
                {parent ? null : <span className="text-sm text-muted-foreground">{t(view.kind === "product" ? "kind_product" : "kind_category")}</span>}
              </button>
            </li>
          ))}
          {categoryExists || !nameOk ? null : (
            <li>
              <button type="button" className="flex min-h-11 w-full items-center px-3 py-2 text-start font-medium hover:bg-muted" onClick={() => { props.onNew("category", text); }}>
                {t("categories_create", { name: cleanText(text) })}
              </button>
            </li>
          )}
          {exists || !nameOk || parent ? null : (
            <li>
              <button type="button" className="flex min-h-11 w-full items-center px-3 py-2 text-start font-medium hover:bg-muted" onClick={() => { props.onNew("product", text); }}>
                {t("product_create", { name: cleanText(text) })}
              </button>
            </li>
          )}
        </ul>
      )}
      {matches.length > MOST_LISTED ? <p className="text-sm text-muted-foreground">{t("categories_more", { count: matches.length - MOST_LISTED })}</p> : null}
    </div>
  );
}
