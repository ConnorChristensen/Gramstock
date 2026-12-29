// The family tree on the food form (B2, B10, B16): the food being edited, the categories above it and the foods below it, as cards
// joined by lines. This is the state behind those cards, as pure functions so it is tested without a screen.
//
// A card is a node, a line is a link from a category to a food inside it. Links read from the server are `original`; the form saves
// the difference between the links it now has and those, so a card that was never loaded (a parent's other children) is never touched.
// A card is either a food (existing or to be created) or an empty slot: a card added with a plus, waiting for a choice.
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import { newId, FoodId as FoodIdSchema, type FoodId } from "@gramstock/shared/ids";
import type { Ancestor } from "@gramstock/shared/inheritance";
import { cleanText, MAX_NAME, parseSize, type FormErrorCode } from "./food-form-model.ts";

export type NodeKind = "product" | "category" | "slot";

export interface GraphNode {
  readonly key: FoodId;
  readonly kind: NodeKind;
  /** True for a food the server already has. */
  readonly existing: boolean;
  readonly name: string;
  /** A recipe's dish: its name is shown, not typed, since only the recipe changes it. */
  readonly dish: boolean;
  /** The name when read from the server, to see whether it was renamed. */
  readonly originalName: string;
  /** The `updated_at` read, which a rename sends back (ERD rule 6.12); null for a new food. */
  readonly version: Timestamp | null;
  readonly measure: Measure;
  /** For a new product only, as typed. */
  readonly packageSize: string;
  /** For a slot: which side of the card it was added on. */
  readonly side: "parent" | "child" | null;
}

/** A line: `category` holds `member`. */
export interface Link {
  readonly category: FoodId;
  readonly member: FoodId;
}

export interface Graph {
  /** The food the form is for. */
  readonly main: FoodId;
  readonly nodes: readonly GraphNode[];
  readonly links: readonly Link[];
  /** The links the server has, as far as they were read. */
  readonly original: readonly Link[];
  /** Original links the person took out. */
  readonly removed: readonly Link[];
  /** Cards whose own parents were read. */
  readonly loaded: readonly FoodId[];
}

const same = (a: Link, b: Link): boolean => a.category === b.category && a.member === b.member;
const has = (links: readonly Link[], link: Link): boolean => links.some((other) => same(other, link));

/** A card for a food the server has. */
export function existingNode(view: FoodViewWire): GraphNode {
  return {
    key: view.food.id,
    kind: view.kind,
    existing: true,
    name: view.food.name,
    dish: view.kind === "product" && view.product.prepared,
    originalName: view.food.name,
    version: view.food.updated_at,
    measure: view.food.measure,
    packageSize: "",
    side: null,
  };
}

/** The graph for a form: the main food alone, or with the links read for an edit. */
export function startGraph(main: GraphNode, parents: readonly FoodViewWire[] = [], members: readonly FoodViewWire[] = []): Graph {
  const links: Link[] = [
    ...parents.map((view) => ({ category: view.food.id, member: main.key })),
    ...members.map((view) => ({ category: main.key, member: view.food.id })),
  ];
  const nodes = [main, ...[...parents, ...members].map(existingNode)];
  return { main: main.key, nodes, links, original: links, removed: [], loaded: [main.key] };
}

export function nodeOf(graph: Graph, key: FoodId): GraphNode | null {
  return graph.nodes.find((node) => node.key === key) ?? null;
}

/** The categories directly above a card, and the foods directly inside it. */
export function parentsOf(graph: Graph, key: FoodId): readonly GraphNode[] {
  return graph.links.filter((link) => link.member === key).flatMap((link) => nodeOf(graph, link.category) ?? []);
}
export function childrenOf(graph: Graph, key: FoodId): readonly GraphNode[] {
  return graph.links.filter((link) => link.category === key).flatMap((link) => nodeOf(graph, link.member) ?? []);
}

/**
 * The saved categories above the main food, each with how many steps up it is at its nearest (a parent is 1). One made on the form has
 * no settings yet, but is walked through to those above it.
 */
export function categoriesAbove(graph: Graph): readonly Ancestor[] {
  const found = new Map<FoodId, number>([[graph.main, 0]]);
  let level: readonly FoodId[] = [graph.main];
  for (let distance = 1; level.length > 0; distance += 1) {
    level = [...new Set(level.flatMap((key) => parentsOf(graph, key)).filter((node) => node.kind === "category" && !found.has(node.key)).map((node) => node.key))];
    level.forEach((key) => found.set(key, distance));
  }
  return [...found].filter(([key]) => key !== graph.main && nodeOf(graph, key)?.existing === true).map(([category, distance]) => ({ category, distance }));
}

/** Drops every card that no longer joins the main food by lines, with its lines. */
function prune(graph: Graph): Graph {
  const reached = new Set<FoodId>([graph.main]);
  for (let grew = true; grew;) {
    grew = false;
    for (const link of graph.links) {
      if (reached.has(link.category) !== reached.has(link.member)) {
        reached.add(link.category);
        reached.add(link.member);
        grew = true;
      }
    }
  }
  return {
    ...graph,
    nodes: graph.nodes.filter((node) => reached.has(node.key)),
    links: graph.links.filter((link) => reached.has(link.category) && reached.has(link.member)),
    // A card that left the screen has its parents read again if it comes back, or they would not be shown.
    loaded: graph.loaded.filter((key) => reached.has(key)),
  };
}

function slot(measure: Measure, side: "parent" | "child"): GraphNode {
  return { key: newId(FoodIdSchema), kind: "slot", existing: false, name: "", dish: false, originalName: "", version: null, measure, packageSize: "", side };
}

/** The plus on top of a card: an empty card above it. */
export function addParentSlot(graph: Graph, below: FoodId, measure: Measure): Graph {
  const added = slot(measure, "parent");
  return { ...graph, nodes: [...graph.nodes, added], links: [...graph.links, { category: added.key, member: below }] };
}

/** The plus under a category: an empty card inside it. */
export function addChildSlot(graph: Graph, above: FoodId, measure: Measure): Graph {
  const added = slot(measure, "child");
  return { ...graph, nodes: [...graph.nodes, added], links: [...graph.links, { category: above, member: added.key }] };
}

function replaceSlot(graph: Graph, slotKey: FoodId, node: GraphNode): Graph {
  const links = graph.links.map((link) => ({ category: link.category === slotKey ? node.key : link.category, member: link.member === slotKey ? node.key : link.member }));
  // Choosing a food already on screen would draw it twice: the choice is dropped by the picker, so this is only a guard.
  const nodes = graph.nodes.filter((other) => other.key === slotKey || other.key !== node.key).map((other) => (other.key === slotKey ? node : other));
  return { ...graph, nodes, links };
}

/** An empty card becomes a food the server has. */
export function chooseExisting(graph: Graph, slotKey: FoodId, view: FoodViewWire): Graph {
  return replaceSlot(graph, slotKey, existingNode(view));
}

/** Puts a card straight into a category the server has, without an empty card first (B15). */
export function joinCategory(graph: Graph, key: FoodId, view: FoodViewWire): Graph {
  const link = { category: view.food.id, member: key };
  const nodes = nodeOf(graph, view.food.id) === null ? [...graph.nodes, existingNode(view)] : graph.nodes;
  return has(graph.links, link) ? graph : { ...graph, nodes, links: [...graph.links, link] };
}

/** An empty card becomes a new category or product, to be created when the form is saved (B16). */
export function chooseNew(graph: Graph, slotKey: FoodId, kind: "category" | "product", name: string): Graph {
  const current = nodeOf(graph, slotKey);
  if (current === null) {
    return graph;
  }
  return replaceSlot(graph, slotKey, { ...current, kind, name: cleanText(name), side: null });
}

export function renameNode(graph: Graph, key: FoodId, name: string): Graph {
  return { ...graph, nodes: graph.nodes.map((node) => (node.key === key ? { ...node, name } : node)) };
}

export function setNodeFields(graph: Graph, key: FoodId, fields: { readonly measure?: Measure; readonly packageSize?: string }): Graph {
  return { ...graph, nodes: graph.nodes.map((node) => (node.key === key ? { ...node, ...fields } : node)) };
}

/** The × on a card: takes out the line to the card it hangs from, and every card only that line held up. */
export function removeLink(graph: Graph, link: Link): Graph {
  const removed = has(graph.original, link) && !has(graph.removed, link) ? [...graph.removed, link] : graph.removed;
  return prune({ ...graph, links: graph.links.filter((other) => !same(other, link)), removed });
}

/** Which end of its line a card is: above (the category) or inside (the member). */
export type Direction = "up" | "down";

/**
 * The lines the person added on the far side of a card (categories above a card above, foods inside a card inside), which go with the
 * card's replacement. Empty while another line holds the card on screen, since they stay with it then. Stored lines are the old food's own.
 */
function carriedLinks(graph: Graph, link: Link, direction: Direction): readonly Link[] {
  const card = direction === "up" ? link.category : link.member;
  if (nodeOf(removeLink(graph, link), card) !== null) {
    return [];
  }
  return graph.links.filter((other) => !same(other, link) && !has(graph.original, other) && (direction === "up" ? other.member : other.category) === card);
}

/** The foods that can't take a card's place: itself, those that stay on screen without it, and those that would move onto the new one. */
export function takenFor(graph: Graph, link: Link, direction: Direction): ReadonlySet<FoodId> {
  return new Set([
    direction === "up" ? link.category : link.member,
    ...removeLink(graph, link).nodes.map((node) => node.key),
    ...carriedLinks(graph, link, direction).map((other) => (direction === "up" ? other.category : other.member)),
  ]);
}

/** A card becomes another food: its line now joins that one. The food it was is not touched, only no longer joined here. */
export function replaceCard(graph: Graph, link: Link, direction: Direction, node: GraphNode): Graph {
  const card = direction === "up" ? link.category : link.member;
  const joined = direction === "up" ? { category: node.key, member: link.member } : { category: link.category, member: node.key };
  const carried = carriedLinks(graph, link, direction);
  // A product holds nothing, so what was inside the card can't move to one.
  const moved = direction === "down" && node.kind === "product" ? [] : carried.map((other) => (direction === "up" ? { category: other.category, member: node.key } : { category: node.key, member: other.member }));
  const removed = has(graph.original, link) && !has(graph.removed, link) ? [...graph.removed, link] : graph.removed;
  const links = [...graph.links.filter((other) => !same(other, link) && !has(carried, other)), joined, ...moved];
  const nodes = [...graph.nodes.filter((other) => other.key !== node.key && (other.key !== card || links.some((line) => line.category === card || line.member === card))), node];
  return prune({ ...graph, nodes, links, removed });
}

/** A card for a food to be made when the form is saved (B16). */
export function newNode(kind: "category" | "product", name: string, measure: Measure): GraphNode {
  return { key: newId(FoodIdSchema), kind, existing: false, name: cleanText(name), dish: false, originalName: "", version: null, measure, packageSize: "", side: null };
}

/** The main food became a product, which holds nothing: its children go. */
export function dropChildren(graph: Graph, key: FoodId): Graph {
  return graph.links.filter((link) => link.category === key).reduce(removeLink, graph);
}

/** Adds what was read about a card's parents (a card shown above the food), without bringing back a line the person took out. */
export function mergeParents(graph: Graph, key: FoodId, parents: readonly FoodViewWire[]): Graph {
  if (graph.loaded.includes(key)) {
    return graph;
  }
  const fresh = parents.map((view) => ({ category: view.food.id, member: key })).filter((link) => !has(graph.removed, link));
  const nodes = [...graph.nodes, ...parents.filter((view) => nodeOf(graph, view.food.id) === null).map(existingNode)];
  const links = [...graph.links, ...fresh.filter((link) => !has(graph.links, link))];
  const read = parents.map((view) => ({ category: view.food.id, member: key })).filter((link) => !has(graph.original, link));
  return { ...graph, nodes, links, original: [...graph.original, ...read], loaded: [...graph.loaded, key] };
}

/** What a save has to write, apart from the main food itself. */
export interface Changes {
  readonly created: readonly GraphNode[];
  readonly renamed: readonly GraphNode[];
  readonly added: readonly Link[];
  readonly removed: readonly Link[];
}

export function changesOf(graph: Graph): Changes {
  return {
    created: graph.nodes.filter((node) => !node.existing && node.kind !== "slot" && node.key !== graph.main),
    renamed: graph.nodes.filter((node) => node.existing && node.key !== graph.main && cleanText(node.name) !== node.originalName),
    added: graph.links.filter((link) => !has(graph.original, link)),
    // A line taken out and then put back stays.
    removed: graph.removed.filter((link) => !has(graph.links, link)),
  };
}

/** The problems on the cards, by card: an empty card, a bad name, a missing size on a new product. */
export function readGraph(graph: Graph): Readonly<Record<string, FormErrorCode>> {
  const errors: Record<string, FormErrorCode> = {};
  for (const node of graph.nodes) {
    if (node.key === graph.main) {
      continue;
    }
    if (node.kind === "slot") {
      errors[node.key] = "slot_empty";
      continue;
    }
    const name = cleanText(node.name);
    if (name === "") {
      errors[node.key] = "name_required";
    } else if (name.length > MAX_NAME) {
      errors[node.key] = "name_too_long";
    } else if (!node.existing && node.kind === "product") {
      const size = parseSize(node.packageSize);
      if (!size.ok) {
        errors[`size:${node.key}`] = size.error;
      } else if (size.value === null) {
        errors[`size:${node.key}`] = "size_required";
      }
    }
  }
  return errors;
}
