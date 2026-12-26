// The part of the catalog recipes calls (`CatalogForRecipes`), kept in memory: enough foods and categories to
// test with. The host's tests run recipes on the real catalog.
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import { FoodRecord, ProductRecord } from "@gramstock/catalog-contract/records";
import type { CatalogForRecipes } from "@gramstock/recipes-contract/catalog-port";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId } from "@gramstock/shared/ids";
import type { Measure } from "@gramstock/shared/amounts/shared";

const STAMP = Timestamp.parse("2026-01-01T10:00:00.000Z");

export class FakeCatalog implements CatalogForRecipes {
  readonly foods = new Map<FoodId, FoodView>();
  private readonly members = new Map<FoodId, Set<FoodId>>();
  /** How often a dish was made or renamed, to see that a refused save touched nothing. */
  saved = 0;

  private put(id: FoodId, kind: "product" | "category", name: string, measure: Measure, prepared = false, listed = true): FoodId {
    const food = FoodRecord.parse({ id, kind, name, measure, archived_at: null, created_at: STAMP, updated_at: STAMP });
    this.foods.set(
      id,
      kind === "category"
        ? { kind, food }
        : { kind, food, product: ProductRecord.parse({ food_id: id, brand: null, package_size: null, loose: true, prepared, listed, created_at: STAMP, updated_at: STAMP }) },
    );
    return id;
  }

  product(name: string, measure: Measure = "g"): FoodId {
    return this.put(newId(FoodId), "product", name, measure);
  }

  category(name: string, members: readonly FoodId[] = []): FoodId {
    const id = this.put(newId(FoodId), "category", name, "g");
    this.members.set(id, new Set(members));
    return id;
  }

  link(category: FoodId, member: FoodId): void {
    this.members.get(category)?.add(member);
  }

  unlink(category: FoodId, member: FoodId): void {
    this.members.get(category)?.delete(member);
  }

  remove(id: FoodId): void {
    const view = this.require(id);
    this.foods.set(id, { ...view, food: { ...view.food, archived_at: STAMP } });
  }

  nameOf(id: FoodId): string {
    return this.require(id).food.name;
  }

  private require(id: FoodId): FoodView {
    const view = this.foods.get(id);
    if (view === undefined) {
      throw new CatalogFailure({ code: "food_not_found", food_id: id });
    }
    return view;
  }

  getFoods: CatalogForRecipes["getFoods"] = (_context, { ids }) =>
    Promise.resolve(ids.flatMap((id) => this.foods.get(FoodId.parse(id)) ?? []));

  listFoods: CatalogForRecipes["listFoods"] = () =>
    Promise.resolve([...this.foods.values()].filter((view) => view.food.archived_at === null && (view.kind !== "product" || view.product.listed)));

  descendants: CatalogForRecipes["descendants"] = (_context, { id }) => {
    const found = new Set<FoodId>();
    const visit = (category: FoodId): void => {
      for (const member of this.members.get(category) ?? []) {
        if (!found.has(member)) {
          found.add(member);
          visit(member);
        }
      }
    };
    visit(FoodId.parse(id));
    return Promise.resolve([...found].map((member) => this.require(member)));
  };

  saveDish: CatalogForRecipes["saveDish"] = (_context, input) => Promise.resolve().then(() => {
    const id = FoodId.parse(input.id);
    const existing = this.foods.get(id);
    if (existing !== undefined && !(existing.kind === "product" && existing.product.prepared)) {
      throw new CatalogFailure({ code: "id_in_use", food_id: id });
    }
    if (existing !== undefined && existing.food.archived_at !== null) {
      throw new CatalogFailure({ code: "food_archived", food_id: id });
    }
    this.saved += 1;
    this.put(id, "product", input.name, "g", true, existing?.kind === "product" ? existing.product.listed : (input.listed ?? true));
    return this.require(id);
  });

  archiveDish: CatalogForRecipes["archiveDish"] = (_context, input) => {
    const id = FoodId.parse(input.id);
    this.remove(id);
    return Promise.resolve(this.require(id));
  };
}
