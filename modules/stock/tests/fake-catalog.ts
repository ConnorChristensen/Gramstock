// A small stand-in for the catalog, implementing the part of its contract that stock calls
// (`CatalogForStock`). Stock may import only the catalog's contract, never its code (ERD section 10), so
// its tests wire this instead of the real module; the host's tests (milestone 3) run both together.
// Households are kept apart as in the real catalog: a food of another household is "not found".
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import type { FoodView } from "@gramstock/catalog-contract/inputs";
import { BarcodeRecord, FoodRecord, InheritanceChoiceRecord, ProductRecord } from "@gramstock/catalog-contract/records";
import type { CatalogForStock } from "@gramstock/stock-contract/catalog-port";
import { gram } from "@gramstock/shared/amounts/gram";
import { millilitre } from "@gramstock/shared/amounts/millilitre";
import type { Measure } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId, newId } from "@gramstock/shared/ids";
import type { HouseholdId } from "@gramstock/shared/ids";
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
}

export class FakeCatalog implements CatalogForStock {
  private readonly foods = new Map<string, FoodView>();
  private readonly edges: { household: HouseholdId; category: FoodId; member: FoodId }[] = [];
  private readonly barcodes = new Map<string, BarcodeRecord>();
  private readonly choices: InheritanceChoiceRecord[] = [];

  private key(household: HouseholdId, id: FoodId): string {
    return `${household}|${id}`;
  }

  private view(context: RequestContext, id: FoodId): FoodView {
    if (!hasPermission(context, "catalog:read")) {
      throw new CatalogFailure({ code: "permission_denied", permission: "catalog:read" });
    }
    const found = this.foods.get(this.key(context.household, id));
    if (found === undefined) {
      throw new CatalogFailure({ code: "food_not_found", food_id: id });
    }
    return found;
  }

  /** Adds a product to the context's household. */
  addProduct(context: RequestContext, name: string, spec: ProductSpec = {}): FoodId {
    const id = newId(FoodId);
    const measure = spec.measure ?? "g";
    const sizeNumber = spec.size === undefined ? 500 : spec.size;
    const size = sizeNumber === null ? null : measure === "g" ? gram.of(sizeNumber) : millilitre.of(sizeNumber);
    const food = FoodRecord.parse({
      id,
      household_id: context.household,
      kind: "product",
      name,
      measure,
      archived_at: null,
      created_at: STAMP,
      updated_at: STAMP,
    });
    const product = ProductRecord.parse({
      food_id: id,
      household_id: context.household,
      brand: null,
      package_size: size,
      loose: spec.loose ?? false,
      created_at: STAMP,
      updated_at: STAMP,
    });
    this.foods.set(this.key(context.household, id), { kind: "product", food, product });
    for (const parent of spec.parents ?? []) {
      this.link(context, parent, id);
    }
    return id;
  }

  /** Adds a category to the context's household. */
  addCategory(context: RequestContext, name: string, spec: { measure?: Measure; parents?: readonly FoodId[] } = {}): FoodId {
    const id = newId(FoodId);
    const food = FoodRecord.parse({
      id,
      household_id: context.household,
      kind: "category",
      name,
      measure: spec.measure ?? "g",
      archived_at: null,
      created_at: STAMP,
      updated_at: STAMP,
    });
    this.foods.set(this.key(context.household, id), { kind: "category", food });
    for (const parent of spec.parents ?? []) {
      this.link(context, parent, id);
    }
    return id;
  }

  link(context: RequestContext, category: FoodId, member: FoodId): void {
    this.edges.push({ household: context.household, category, member });
  }

  archive(context: RequestContext, id: FoodId): void {
    const found = this.view(context, id);
    const archived = { ...found.food, archived_at: STAMP };
    this.foods.set(this.key(context.household, id), found.kind === "product" ? { kind: "product", food: archived, product: found.product } : { kind: "category", food: archived });
  }

  addBarcode(context: RequestContext, code: string, product: FoodId, packagesPerScan = 1): void {
    this.barcodes.set(
      `${context.household}|${code}`,
      BarcodeRecord.parse({ household_id: context.household, barcode: code, product_id: product, packages_per_scan: packagesPerScan, created_at: STAMP, updated_at: STAMP }),
    );
  }

  choose(context: RequestContext, food: FoodId, settingKey: string, winner: FoodId): void {
    this.choices.push(
      InheritanceChoiceRecord.parse({
        household_id: context.household,
        food_id: food,
        setting_key: settingKey,
        winning_category_id: winner,
        created_at: STAMP,
        updated_at: STAMP,
      }),
    );
  }

  getFood: CatalogForStock["getFood"] = (context, input) => Promise.resolve(this.view(context, FoodId.parse(input.id)));

  findByBarcode: CatalogForStock["findByBarcode"] = (context, input) => {
    const barcode = this.barcodes.get(`${context.household}|${input.barcode}`);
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
        if (edge.household === context.household && frontier.includes(edge.member) && edge.category !== start && !found.has(edge.category)) {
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
        if (edge.household === context.household && frontier.includes(edge.category) && edge.member !== start && !found.has(edge.member)) {
          found.add(edge.member);
          next.push(edge.member);
        }
      }
      frontier = next;
    }
    return Promise.resolve(Array.from(found, (id) => this.view(context, id)));
  };

  inheritanceChoices: CatalogForStock["inheritanceChoices"] = (context, input) => {
    const food = FoodId.parse(input.id);
    this.view(context, food);
    return Promise.resolve(this.choices.filter((choice) => choice.household_id === context.household && choice.food_id === food));
  };
}
