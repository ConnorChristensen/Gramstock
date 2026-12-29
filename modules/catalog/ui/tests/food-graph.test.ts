// The family tree's state: which cards there are, which lines join them, and what a save has to write.
import { expect, test } from "bun:test";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import { FoodName } from "@gramstock/catalog-contract/records";
import { FoodId, newId } from "@gramstock/shared/ids";
import { Timestamp } from "@gramstock/shared/dates";
import {
  addChildSlot,
  addParentSlot,
  categoriesAbove,
  changesOf,
  childrenOf,
  chooseExisting,
  chooseNew,
  replaceCard,
  takenFor,
  dropChildren,
  existingNode,
  mergeParents,
  nodeOf,
  parentsOf,
  readGraph,
  removeLink,
  renameNode,
  setNodeFields,
  startGraph,
  type Graph,
  type GraphNode,
} from "../src/food-graph.ts";

const id = (n: number) => FoodId.parse(`01900000-0000-7000-8000-${String(n).padStart(12, "0")}`);
const VERSION = Timestamp.parse("2026-12-21T09:00:00.000Z");

function category(n: number, name: string): FoodViewWire {
  return { kind: "category", food: { id: id(n), kind: "category", name: FoodName.parse(name), measure: "g", density_g_per_ml: null, density_source: null, special: null, archived_at: null, created_at: VERSION, updated_at: VERSION } };
}

const main: GraphNode = { key: id(1), kind: "category", existing: false, name: "", originalName: "", dish: false, version: null, measure: "g", packageSize: "", side: null };

/** The main food with one empty card above it. */
function withSlotAbove(graph: Graph): { graph: Graph; slot: GraphNode } {
  const next = addParentSlot(graph, graph.main, "g");
  const slot = parentsOf(next, graph.main).find((node) => node.kind === "slot");
  if (slot === undefined) {
    throw new Error("no slot was added");
  }
  return { graph: next, slot };
}

test("a plus adds an empty card joined by a line, above or below", () => {
  const above = addParentSlot(startGraph(main), id(1), "g");
  expect(parentsOf(above, id(1)).map((node) => node.kind)).toEqual(["slot"]);
  const below = addChildSlot(above, id(1), "ml");
  expect(childrenOf(below, id(1)).map((node) => [node.kind, node.side, node.measure])).toEqual([["slot", "child", "ml"]]);
  expect(readGraph(below)).toEqual({ [parentsOf(below, id(1))[0]?.key ?? ""]: "slot_empty", [childrenOf(below, id(1))[0]?.key ?? ""]: "slot_empty" });
});

test("choosing an existing food or naming a new one fills the card and keeps its line", () => {
  const { graph, slot } = withSlotAbove(startGraph(main));
  const existing = chooseExisting(graph, slot.key, category(2, "Test Dairy"));
  expect(parentsOf(existing, id(1)).map((node) => [node.key, node.name, node.existing])).toEqual([[id(2), "Test Dairy", true]]);
  const made = chooseNew(graph, slot.key, "category", "  Test Cultured ");
  expect(parentsOf(made, id(1)).map((node) => [node.key, node.name, node.existing, node.kind])).toEqual([[slot.key, "Test Cultured", false, "category"]]);
  expect(readGraph(made)).toEqual({});
});

test("a save writes the new foods, the renames and the lines that were added or taken out, and nothing else", () => {
  const dairy = category(2, "Test Dairy");
  const cheese = category(3, "Test Cheese");
  const start = startGraph(existingNode(category(1, "Test Milk")), [dairy], [cheese]);
  expect(changesOf(start)).toEqual({ created: [], renamed: [], added: [], removed: [] });

  const { graph, slot } = withSlotAbove(start);
  const edited = renameNode(chooseNew(graph, slot.key, "category", "Test Drinks"), id(2), "Test Dairy Foods");
  const changes = changesOf(edited);
  expect(changes.created.map((node) => node.name)).toEqual(["Test Drinks"]);
  expect(changes.renamed.map((node) => node.name)).toEqual(["Test Dairy Foods"]);
  expect(changes.added).toEqual([{ category: slot.key, member: id(1) }]);

  const taken = removeLink(edited, { category: id(2), member: id(1) });
  expect(changesOf(taken).removed).toEqual([{ category: id(2), member: id(1) }]);
  expect(nodeOf(taken, id(2))).toBeNull();
});

test("taking out a card takes out the cards only it held up, but a line never read is never removed", () => {
  const start = startGraph(existingNode(category(1, "Test Milk")), [category(2, "Test Dairy")]);
  const loaded = mergeParents(start, id(2), [category(4, "Test Food")]);
  expect(parentsOf(loaded, id(2)).map((node) => node.name)).toEqual(["Test Food"]);
  const taken = removeLink(loaded, { category: id(2), member: id(1) });
  expect(taken.nodes.map((node) => node.key)).toEqual([id(1)]);
  // Only the line the person cut is written; the pruned card's own line was not touched.
  expect(changesOf(taken).removed).toEqual([{ category: id(2), member: id(1) }]);
});

test("reading a card's parents twice changes nothing, and a line that was read and cut stays cut", () => {
  const start = startGraph(existingNode(category(1, "Test Milk")), [category(2, "Test Dairy")]);
  const once = mergeParents(start, id(2), [category(4, "Test Food")]);
  expect(mergeParents(once, id(2), [category(4, "Test Food")])).toBe(once);
  const cut = removeLink(once, { category: id(4), member: id(2) });
  expect(parentsOf(cut, id(2))).toEqual([]);
  expect(changesOf(cut).removed).toEqual([{ category: id(4), member: id(2) }]);
});

test("a line taken out and put back is kept, and the card that comes back has its parents read again", () => {
  const dairy = category(2, "Test Dairy");
  const line = { category: id(2), member: id(1) };
  const read = mergeParents(startGraph(main, [dairy]), id(2), [category(3, "Test Fridge")]);
  const { graph, slot } = withSlotAbove(removeLink(read, line));
  const back = chooseExisting(graph, slot.key, dairy);
  expect(changesOf(back)).toMatchObject({ added: [], removed: [] });
  const again = mergeParents(back, id(2), [category(3, "Test Fridge")]);
  expect(parentsOf(again, id(2)).map((node) => node.name)).toEqual(["Test Fridge"]);
  expect(changesOf(again)).toMatchObject({ added: [], removed: [] });
});

test("changing a card moves its line to the other food and renames nothing; cards added above it go along", () => {
  const { graph, slot } = withSlotAbove(mergeParents(startGraph(main, [category(2, "Test Spices")]), id(2), [category(4, "Test Pantry")]));
  const added = addParentSlot(graph, id(2), "g");
  const above = parentsOf(added, id(2)).find((node) => node.kind === "slot");
  const line = { category: id(2), member: id(1) };
  expect(takenFor(added, line, "up").has(id(2))).toBe(true);
  expect(takenFor(added, line, "up").has(id(4))).toBe(false);
  const changed = replaceCard(removeLink(added, { category: slot.key, member: id(1) }), line, "up", existingNode(category(3, "Test Oregano")));
  expect(parentsOf(changed, id(1)).map((node) => node.name)).toEqual(["Test Oregano"]);
  expect(parentsOf(changed, id(3)).map((node) => node.key)).toEqual([above?.key ?? id(9)]);
  const back = chooseExisting(changed, above?.key ?? id(9), category(2, "Test Spices"));
  expect(changesOf(back)).toEqual({ created: [], renamed: [], added: [{ category: id(3), member: id(1) }, { category: id(2), member: id(3) }], removed: [line] });
});

test("a product holds nothing: its children go", () => {
  const { graph } = withSlotAbove(addChildSlot(startGraph(main), id(1), "g") );
  const dropped = dropChildren(graph, id(1));
  expect(childrenOf(dropped, id(1))).toEqual([]);
  expect(parentsOf(dropped, id(1))).toHaveLength(1);
});

test("a new product card needs a name and a package size; a new category only a name", () => {
  const { graph, slot } = withSlotAbove(startGraph(main));
  const product = chooseNew(graph, slot.key, "product", "Test Penne");
  expect(readGraph(product)).toEqual({ [`size:${slot.key}`]: "size_required" });
  expect(readGraph(setNodeFields(product, slot.key, { packageSize: "0" }))).toEqual({ [`size:${slot.key}`]: "size_invalid" });
  expect(readGraph(setNodeFields(product, slot.key, { packageSize: "500" }))).toEqual({});
  expect(readGraph(renameNode(product, slot.key, "  "))).toMatchObject({ [slot.key]: "name_required" });
});

test("the categories above are the saved ones, each at its nearest, through those made on the form (B5b)", () => {
  const node = (name: string, existing: boolean): GraphNode => ({ key: newId(FoodId), kind: "category", existing, name, dish: false, originalName: name, version: null, measure: "g", packageSize: "", side: null });
  const [main, made, near, far] = [node("Test main", true), node("Test made", false), node("Test near", true), node("Test far", true)];
  const link = (category: GraphNode, member: GraphNode) => ({ category: category.key, member: member.key });
  const graph = { ...startGraph(main), nodes: [main, made, near, far], links: [link(made, main), link(near, main), link(far, made), link(far, near), link(near, made)] };
  expect(categoriesAbove(graph)).toEqual([{ category: near.key, distance: 1 }, { category: far.key, distance: 2 }]);
});
