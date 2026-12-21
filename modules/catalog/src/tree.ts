// Reading the food tree (B2, B10): which categories are above a food, and the order foods are listed in.
// The tree is really a graph: a food can have several parents (B2), so a category can be reached by
// more than one path, and each is listed once, at its shortest distance.
import type { FoodRecord } from "@gramstock/catalog-contract/records";
import type { CatalogTransaction } from "@gramstock/catalog-contract/storage";
import type { FoodId, HouseholdId } from "@gramstock/shared/ids";
import type { Ancestor } from "@gramstock/shared/inheritance";
import { foldText } from "@gramstock/shared/text";

/**
 * Every category above `food`, with how many steps up it is (a parent is 1, a grandparent 2), nearest
 * first and by ID within a distance. Archived categories are included: their settings still apply to what
 * is inside them. The food itself is never listed, even if the data were to contain a loop.
 */
export async function ancestorsOf(tx: CatalogTransaction, household: HouseholdId, food: FoodId): Promise<Ancestor[]> {
  const distances = new Map<FoodId, number>();
  let frontier: FoodId[] = [food];
  let distance = 0;
  while (frontier.length > 0) {
    distance += 1;
    const next: FoodId[] = [];
    for (const member of frontier) {
      for (const edge of await tx.listParents(household, member)) {
        if (edge.category_id !== food && !distances.has(edge.category_id)) {
          distances.set(edge.category_id, distance);
          next.push(edge.category_id);
        }
      }
    }
    frontier = next;
  }
  return Array.from(distances, ([category, steps]) => ({ category, distance: steps })).sort(
    (a, b) => a.distance - b.distance || (a.category < b.category ? -1 : 1),
  );
}

/**
 * Every food inside `category` at any depth, each once however many paths lead to it (B2, D4). Archived
 * foods and categories are included and categories are walked through: stock keeps packages of an archived
 * product, and an archived category still holds what is inside it. The category itself is never listed.
 */
export async function descendantsOf(tx: CatalogTransaction, household: HouseholdId, category: FoodId): Promise<FoodId[]> {
  const found = new Set<FoodId>();
  let frontier: FoodId[] = [category];
  while (frontier.length > 0) {
    const next: FoodId[] = [];
    for (const parent of frontier) {
      for (const edge of await tx.listMembers(household, parent)) {
        if (edge.member_id !== category && !found.has(edge.member_id)) {
          found.add(edge.member_id);
          next.push(edge.member_id);
        }
      }
    }
    frontier = next;
  }
  return Array.from(found);
}

/** The order foods are listed in: by folded name (so "Éclair" sits with "E"), then by ID so it is always the same. */
export function byName(a: FoodRecord, b: FoodRecord): number {
  const folded = foldText(a.name);
  const other = foldText(b.name);
  if (folded !== other) {
    return folded < other ? -1 : 1;
  }
  return a.id < b.id ? -1 : 1;
}
