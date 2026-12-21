// Saving the food form (B17). A food's settings live in several modules, so the form sends one write per module in turn: catalog's
// create or edit, its categories and barcodes, then stock's shelf life and "not stocked". Every write is repeat-safe (ERD rule 6.8):
// the caller chose the IDs, so if one step fails the form stays open and saving again sends them all, adding nothing twice. No
// workflow is needed because the person is there to try again. Until it succeeds, the missing settings show as data gaps (B11).
import type { BarcodeRecord, FoodRecord } from "@gramstock/catalog-contract/records";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import type { FoodShelfLifeRecord } from "@gramstock/stock-contract/records";
import type { CatalogApi } from "./api.tsx";
import { hasShelfLife, type Kind, type ParsedForm, type ShelfLifeValues } from "./food-form-model.ts";

/** A category the food is to be in: one that exists, or one created in place by typing its name (B16). */
export interface ParentChoice {
  readonly kind: "existing" | "new";
  readonly id: FoodId;
  readonly name: string;
}

/** What the food was when the form opened an edit, so only what changed is sent. */
export interface Original {
  readonly view: FoodViewWire;
  readonly parents: readonly FoodId[];
  readonly barcodes: readonly BarcodeRecord[];
  /** Null when stock is not installed, or has no row for the food. */
  readonly shelfLife: FoodShelfLifeRecord | null;
  readonly notStocked: boolean;
}

export interface SaveInput {
  readonly id: FoodId;
  readonly kind: Kind;
  readonly measure: Measure;
  readonly loose: boolean;
  readonly form: ParsedForm;
  readonly parents: readonly ParentChoice[];
  /** Null when creating. */
  readonly original: Original | null;
}

/** What a save has already done, kept between tries: the versions the version-checked writes need, and whether the food exists yet. */
export interface Progress {
  foodSaved: boolean;
  foodVersion: Timestamp | null;
  /** `undefined` until the first write, then the version stock last returned (null if it has no row). */
  shelfLifeVersion: Timestamp | null | undefined;
}

export function newProgress(): Progress {
  return { foodSaved: false, foodVersion: null, shelfLifeVersion: undefined };
}

const NONE: ShelfLifeValues = { date_type: null, sealed_days: null, opened_days: null, frozen_days: null, thawed_days: null, usually_frozen: null };

function shelfLifeOf(record: FoodShelfLifeRecord | null): ShelfLifeValues {
  return record === null
    ? NONE
    : {
        date_type: record.date_type,
        sealed_days: record.sealed_days,
        opened_days: record.opened_days,
        frozen_days: record.frozen_days,
        thawed_days: record.thawed_days,
        usually_frozen: record.usually_frozen,
      };
}

function sameShelfLife(a: ShelfLifeValues, b: ShelfLifeValues): boolean {
  return (
    a.date_type === b.date_type &&
    a.sealed_days === b.sealed_days &&
    a.opened_days === b.opened_days &&
    a.frozen_days === b.frozen_days &&
    a.thawed_days === b.thawed_days &&
    a.usually_frozen === b.usually_frozen
  );
}

/** The version of a food a view carries. */
function versionOf(food: FoodRecord): Timestamp {
  return food.updated_at;
}

export async function saveFood(api: CatalogApi, input: SaveInput, progress: Progress): Promise<void> {
  const { catalog, stock } = api;
  const { id, form, original } = input;
  const product = input.kind === "product";
  const brand = input.loose ? null : form.brand;
  const size = input.loose ? null : form.packageSize;

  if (original === null) {
    // Create: the food with the categories it is put in, in one call (B16), then what hangs off it.
    const parents = input.parents.map((parent) => (parent.kind === "new" ? { kind: "new", id: parent.id, name: parent.name } as const : { kind: "existing", id: parent.id } as const));
    const created = product
      ? await catalog.createFood.call({ kind: "product", id, name: form.name, measure: input.measure, brand, package_size: size, loose: input.loose, parents })
      : await catalog.createFood.call({ kind: "category", id, name: form.name, measure: input.measure, parents });
    progress.foodSaved = true;
    progress.foodVersion = versionOf(created.food);
  } else {
    await editFood(api, input, original, progress);
  }

  if (product) {
    const had = new Map<string, number>((original?.barcodes ?? []).map((barcode) => [barcode.barcode, barcode.packages_per_scan]));
    const wanted = new Set(form.barcodes.map((barcode) => barcode.code));
    for (const barcode of form.barcodes) {
      if (had.get(barcode.code) !== barcode.perScan) {
        await catalog.setBarcode.call({ barcode: barcode.code, product_id: id, packages_per_scan: barcode.perScan });
      }
    }
    for (const barcode of original?.barcodes ?? []) {
      if (!wanted.has(barcode.barcode)) {
        await catalog.removeBarcode.call({ barcode: barcode.barcode });
      }
    }
  }

  if (stock !== null) {
    const before = shelfLifeOf(original?.shelfLife ?? null);
    progress.shelfLifeVersion ??= original?.shelfLife?.updated_at ?? null;
    if (!sameShelfLife(before, form.shelfLife)) {
      if (hasShelfLife(form.shelfLife)) {
        const saved = await stock.setFoodShelfLife.call({ food_id: id, expected_updated_at: progress.shelfLifeVersion, ...form.shelfLife });
        progress.shelfLifeVersion = saved.updated_at;
      } else {
        await stock.clearFoodShelfLife.call({ food_id: id });
        progress.shelfLifeVersion = null;
      }
    }
    if (form.notStocked !== (original?.notStocked ?? false)) {
      await stock.setNotStocked.call({ food_id: id, not_stocked: form.notStocked });
    }
  }
}

async function editFood(api: CatalogApi, input: SaveInput, original: Original, progress: Progress): Promise<void> {
  const { catalog } = api;
  const { id, form } = input;
  const food = original.view.food;
  const before = original.view.kind === "product" ? original.view.product : null;

  // A category the person made in place is created first, so it can then take the food in.
  for (const parent of input.parents) {
    if (parent.kind === "new") {
      await catalog.createFood.call({ kind: "category", id: parent.id, name: parent.name, measure: input.measure, parents: [] });
    }
  }

  const brand = input.loose ? null : form.brand;
  const size = input.loose ? null : form.packageSize;
  const changed =
    form.name !== food.name ||
    (before !== null && (brand !== before.brand || size !== before.package_size || input.loose !== before.loose));
  if (changed) {
    const updated = await catalog.updateFood.call({
      id,
      expected_updated_at: progress.foodVersion ?? versionOf(food),
      name: form.name,
      ...(before === null ? {} : { brand, package_size: size, loose: input.loose }),
    });
    progress.foodVersion = versionOf(updated.food);
  }
  progress.foodSaved = true;

  const wanted = new Set(input.parents.map((parent) => parent.id));
  for (const parent of input.parents) {
    if (!original.parents.includes(parent.id)) {
      await catalog.addMembership.call({ category_id: parent.id, member_id: id });
    }
  }
  for (const parent of original.parents) {
    if (!wanted.has(parent)) {
      await catalog.removeMembership.call({ category_id: parent, member_id: id });
    }
  }
}
