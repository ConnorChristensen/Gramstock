// A small stand-in for the catalog, implementing the part of its contract that stock calls
// (`CatalogForStock`). Stock may import only the catalog's contract, never its code (ERD section 10), so
// its tests wire this instead of the real module; the host's tests run both together.
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import { CatalogEvent } from "@gramstock/catalog-contract/events";
import type { DensityView, FoodView } from "@gramstock/catalog-contract/inputs";
import { BarcodeRecord, FoodRecord, ProductRecord } from "@gramstock/catalog-contract/records";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import { DEFAULT_DENSITY, Density } from "@gramstock/shared/amounts/density";
import { gram } from "@gramstock/shared/amounts/gram";
import { millilitre } from "@gramstock/shared/amounts/millilitre";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { EventId, FoodId, newId } from "@gramstock/shared/ids";
import { resolveInherited } from "@gramstock/shared/inheritance";
import type { Ancestor } from "@gramstock/shared/inheritance";
import { hasPermission } from "@gramstock/shared/request-context";
import type { RequestContext } from "@gramstock/shared/request-context";

const STAMP = Timestamp.parse("2026-01-01T00:00:00.000Z");

export interface ProductSpec {
  readonly measure?: Measure;
  /** In g or ml; null for no package size. Default 500. */
  readonly size?: number | null;
  readonly loose?: boolean;
  readonly parents?: readonly FoodId[];
  /** g per ml. */
  readonly density?: number;
}

export class FakeCatalog implements CatalogForStock {
  private readonly foods = new Map<string, FoodView>();
  private readonly edges: { category: FoodId; member: FoodId }[] = [];
  private readonly barcodes = new Map<string, BarcodeRecord>();
  private readonly densityOf = new Map<FoodId, Density>();
  private readonly events: CatalogEvent[] = [];

  private view(context: RequestContext, id: FoodId): FoodView {
    if (!hasPermission(context, "catalog:read")) {
      throw new CatalogFailure({ code: "permission_denied", permission: "catalog:read" });
    }
    const found = this.foods.get(id);
    if (found === undefined) {
      throw new CatalogFailure({ code: "food_not_found", food_id: id });
    }
    return found;
  }

  /** Adds a product. */
  addProduct(context: RequestContext, name: string, spec: ProductSpec = {}): FoodId {
    const id = newId(FoodId);
    const measure = spec.measure ?? "g";
    const sizeNumber = spec.size === undefined ? 500 : spec.size;
    const size = sizeNumber === null ? null : measure === "g" ? gram.of(sizeNumber) : millilitre.of(sizeNumber);
    const food = FoodRecord.parse({
      id,
      kind: "product",
      name,
      measure,
      archived_at: null,
      created_at: STAMP,
      updated_at: STAMP,
    });
    const product = ProductRecord.parse({
      food_id: id,
      brand: null,
      package_size: size,
      loose: spec.loose ?? false,
      prepared: false,
      listed: true,
      created_at: STAMP,
      updated_at: STAMP,
    });
    this.foods.set(id, { kind: "product", food, product });
    if (spec.density !== undefined) {
      this.setDensity(id, spec.density);
    }
    for (const parent of spec.parents ?? []) {
      this.link(context, parent, id);
    }
    return id;
  }

  /** Changes a product's package size, as editing the product does. */
  setPackageSize(context: RequestContext, id: FoodId, size: number): void {
    const found = this.view(context, id);
    if (found.kind !== "product") {
      throw new CatalogFailure({ code: "food_not_found", food_id: id });
    }
    const previous = found.product.package_size;
    this.foods.set(id, { ...found, product: { ...found.product, package_size: (found.food.measure === "g" ? gram : millilitre).of(size) } });
    this.events.push(CatalogEvent.parse({ specversion: "1.0", id: newId(EventId), source: "catalog", type: "catalog.food.changed", subject: id, time: STAMP, data: previous === null ? {} : { previous_package_size: String(previous) } }));
  }

  listEvents: CatalogForStock["listEvents"] = (context, input) =>
    Promise.resolve(this.events.filter((event) => input.after === null || input.after === undefined || event.id > input.after).slice(0, input.limit));

  setDensity(food: FoodId, gramsPerMl: number): void {
    this.densityOf.set(food, Density.parse(Math.round(gramsPerMl * 1000)));
  }

  densities: CatalogForStock["densities"] = async (context, input) => {
    const views: DensityView[] = [];
    for (const food_id of input.ids.map((id) => FoodId.parse(id))) {
      const found = resolveInherited({ food: food_id, ancestors: await this.ancestors(context, { id: food_id }), values: this.densityOf });
      if (found.kind === "own") {
        views.push({ kind: "own", food_id, density: found.value });
      } else if (found.kind === "inherited" || found.kind === "chosen") {
        views.push({ kind: "inherited", food_id, density: found.value, from: found.from });
      } else {
        views.push({ kind: "unset", food_id, density: DEFAULT_DENSITY });
      }
    }
    return views;
  };

  /** Adds a category. */
  addCategory(context: RequestContext, name: string, spec: { measure?: Measure; parents?: readonly FoodId[] } = {}): FoodId {
    const id = newId(FoodId);
    const food = FoodRecord.parse({
      id,
      kind: "category",
      name,
      measure: spec.measure ?? "g",
      archived_at: null,
      created_at: STAMP,
      updated_at: STAMP,
    });
    this.foods.set(id, { kind: "category", food });
    for (const parent of spec.parents ?? []) {
      this.link(context, parent, id);
    }
    return id;
  }

  link(context: RequestContext, category: FoodId, member: FoodId): void {
    this.edges.push({ category, member });
  }

  archive(context: RequestContext, id: FoodId): void {
    const found = this.view(context, id);
    const archived = { ...found.food, archived_at: STAMP };
    this.foods.set(id, found.kind === "product" ? { kind: "product", food: archived, product: found.product } : { kind: "category", food: archived });
  }

  addBarcode(context: RequestContext, code: string, product: FoodId): void {
    this.barcodes.set(
      code,
      BarcodeRecord.parse({ barcode: code, product_id: product, created_at: STAMP, updated_at: STAMP }),
    );
  }


  getFood: CatalogForStock["getFood"] = (context, input) => Promise.resolve(this.view(context, FoodId.parse(input.id)));

  getFoods: CatalogForStock["getFoods"] = (context, input) =>
    Promise.resolve(input.ids.map((id) => FoodId.parse(id)).filter((id) => this.foods.has(id)).map((id) => this.view(context, id)));

  findByBarcode: CatalogForStock["findByBarcode"] = (context, input) => {
    const barcode = this.barcodes.get(input.barcode);
    return Promise.resolve(barcode === undefined ? null : { barcode, product: this.view(context, barcode.product_id) });
  };

  ancestors: CatalogForStock["ancestors"] = (context, input) => {
    const start = FoodId.parse(input.id);
    this.view(context, start);
    const found = new Map<FoodId, number>();
    let frontier: FoodId[] = [start];
    for (let distance = 1; frontier.length > 0; distance += 1) {
      const next: FoodId[] = [];
      for (const edge of this.edges) {
        if (frontier.includes(edge.member) && edge.category !== start && !found.has(edge.category)) {
          found.set(edge.category, distance);
          next.push(edge.category);
        }
      }
      frontier = next;
    }
    const result: Ancestor[] = Array.from(found, ([category, distance]) => ({ category, distance }));
    return Promise.resolve(result);
  };

  descendants: CatalogForStock["descendants"] = (context, input) => {
    const start = FoodId.parse(input.id);
    const category = this.view(context, start);
    if (category.kind !== "category") {
      throw new CatalogFailure({ code: "not_a_category", food_id: start });
    }
    const found = new Set<FoodId>();
    let frontier: FoodId[] = [start];
    while (frontier.length > 0) {
      const next: FoodId[] = [];
      for (const edge of this.edges) {
        if (frontier.includes(edge.category) && edge.member !== start && !found.has(edge.member)) {
          found.add(edge.member);
          next.push(edge.member);
        }
      }
      frontier = next;
    }
    return Promise.resolve(Array.from(found, (id) => this.view(context, id)));
  };

}
