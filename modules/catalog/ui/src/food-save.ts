// Saving the food form (B17). A food's settings live in several modules, so the form sends one write per module in turn: catalog's
// create or edit, its categories and barcodes, then stock's shelf life, "not stocked" and minimum, then nutrition's values. Every write is repeat-safe (ERD rule 6.8):
// the caller chose the IDs, so if one step fails the form stays open and saving again sends them all, adding nothing twice. No
// workflow is needed because the person is there to try again. Until it succeeds, the missing settings show as data gaps (B11).
import type { FoodRecord } from "@gramstock/catalog-contract/records";
import type { BarcodeWire } from "@gramstock/catalog-contract/wire";
import type { FoodViewWire } from "@gramstock/catalog-contract/wire";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { Timestamp } from "@gramstock/shared/dates";
import type { FoodId } from "@gramstock/shared/ids";
import type { ShelfLifeView } from "@gramstock/stock-contract/inputs";
import type { KeepStockedWire } from "@gramstock/stock-contract/wire";
import type { CatalogApi } from "./api.tsx";
import type { NutritionWrite } from "./nutrition-fields.tsx";
import type { Changes } from "./food-graph.ts";
import { cleanText, parseSize, type Kind, type ParsedForm } from "./food-form-model.ts";
import { pickDraftOf, pickOf } from "./shelf-life-model.ts";

/** What the food was when the form opened an edit, so only what changed is sent. */
export interface Original {
  readonly view: FoodViewWire;
  readonly barcodes: readonly BarcodeWire[];
  /** Null when stock is not installed, and for a category, which has none. */
  readonly shelfLife: ShelfLifeView | null;
  readonly notStocked: boolean;
  /** A category's minimum (B9); null when stock is not installed, and for a product, which has none. */
  readonly minimum: KeepStockedWire | null;
}

/** Whether the food, its barcodes or its stock settings are not what they were when a form opened (J8): saving over them would be refused. */
export function changedSinceOpened(opened: Original, latest: Original): boolean {
  return (
    opened.view.food.updated_at !== latest.view.food.updated_at ||
    (opened.shelfLife?.updated_at ?? null) !== (latest.shelfLife?.updated_at ?? null) ||
    opened.notStocked !== latest.notStocked ||
    (opened.minimum?.updated_at ?? null) !== (latest.minimum?.updated_at ?? null) ||
    JSON.stringify(opened.barcodes) !== JSON.stringify(latest.barcodes)
  );
}

/** Where a new product was filled in from: the barcode looked up, and what the source said that the form has no box for. */
export interface Origin {
  readonly external_id: string;
  readonly name_language: string | null;
  readonly source_categories: readonly string[];
}

/** The USDA food whose values were picked (B4). Its name is English and not taken, so no language is kept. */
export interface UsdaOrigin {
  readonly external_id: string;
  readonly source_categories: readonly string[];
}

export interface SaveInput {
  readonly id: FoodId;
  readonly kind: Kind;
  readonly measure: Measure;
  readonly loose: boolean;
  readonly form: ParsedForm;
  /** The cards around the food: what is created, renamed, joined or separated (B2, B16). */
  readonly changes: Changes;
  /** Null when the values are as they were, or the form has no nutrition boxes. */
  readonly nutrition: NutritionWrite | null;
  readonly origin: Origin | null;
  /** Null when no value saved now was picked from USDA. */
  readonly usda: UsdaOrigin | null;
  /** Null when creating. */
  readonly original: Original | null;
}

/** What a save has already done, kept between tries: the versions the version-checked writes need, and whether the food exists yet. */
export interface Progress {
  foodSaved: boolean;
  foodVersion: Timestamp | null;
  /** `undefined` until the first write, then the version stock last returned (null if it has no row). */
  shelfLifeVersion: Timestamp | null | undefined;
  /** As `shelfLifeVersion`, for the minimum. */
  minimumVersion: Timestamp | null | undefined;
  /** `undefined` until the barcode box is written, then what it last held. */
  barcode: string | null | undefined;
  /** The version of each renamed food after its rename, so a second try is not refused as stale. */
  readonly renameVersions: Map<FoodId, Timestamp>;
}

export function newProgress(): Progress {
  return { foodSaved: false, foodVersion: null, shelfLifeVersion: undefined, minimumVersion: undefined, barcode: undefined, renameVersions: new Map() };
}

/** The version of a food a view carries. */
function versionOf(food: Pick<FoodRecord, "updated_at">): Timestamp {
  return food.updated_at;
}

export async function saveFood(api: CatalogApi, input: SaveInput, progress: Progress): Promise<void> {
  const { catalog, stock } = api;
  const { id, form, original } = input;
  const product = input.kind === "product";
  const brand = input.loose ? null : form.brand;
  const size = input.loose ? null : form.packageSize;

  if (original === null) {
    // Create: the food itself first. Its categories and what it holds are joined after, once they all exist.
    const created = product
      ? await catalog.createFood.call({ kind: "product", id, name: form.name, measure: input.measure, brand, package_size: size, loose: input.loose, density: form.density, parents: [] })
      : await catalog.createFood.call({ kind: "category", id, name: form.name, measure: input.measure, density: form.density, parents: [] });
    progress.foodSaved = true;
    progress.foodVersion = versionOf(created.food);
  } else {
    await editFood(api, input, original, progress);
  }
  await saveCards(api, input, progress);

  if (product) {
    // The form shows the barcode added first and writes only that one: a product's others are not its to remove (B3).
    const current = progress.barcode === undefined ? (original?.barcodes[0]?.barcode ?? null) : progress.barcode;
    if (form.barcode !== current) {
      if (form.barcode === null) {
        if (current !== null) {
          await catalog.removeBarcode.call({ barcode: current });
        }
      } else if (current === null) {
        await catalog.setBarcode.call({ barcode: form.barcode, product_id: id });
      } else {
        // In the old one's place, so it is the one the form shows next.
        await catalog.replaceBarcode.call({ product_id: id, barcode: current, replacement: form.barcode });
      }
      progress.barcode = form.barcode;
    }
  }

  if (input.origin !== null) {
    const { external_id, name_language, source_categories } = input.origin;
    await catalog.setExternalRef.call({ food_id: id, source: "open_food_facts", external_id, name_language, source_categories: [...source_categories] });
  }

  if (input.usda !== null) {
    const { external_id, source_categories } = input.usda;
    await catalog.setExternalRef.call({ food_id: id, source: "usda_fdc", external_id, name_language: null, source_categories: [...source_categories] });
  }

  if (stock !== null) {
    // A new product that picks nothing else is asked for the date each time, best before, with nothing to write.
    if (form.shelf !== null && JSON.stringify(form.shelf) !== JSON.stringify(pickOf(pickDraftOf(original?.shelfLife ?? null)))) {
      progress.shelfLifeVersion ??= original?.shelfLife?.updated_at ?? null;
      const saved = await stock.setFoodShelfLife.call({ food_id: id, expected_updated_at: progress.shelfLifeVersion, pick: form.shelf });
      progress.shelfLifeVersion = saved.updated_at;
    }
    // A minimum is taken away before the food is marked not stocked, and set after it is unmarked: stock refuses both at once (B9a).
    const minimumChanged = form.minimum !== (original?.minimum?.min_amount ?? null);
    const setMinimum = async () => {
      if (progress.minimumVersion === undefined) {
        progress.minimumVersion = original?.minimum?.updated_at ?? null;
      }
      const saved = await stock.setKeepStocked.call({ food_id: id, min_amount: form.minimum, expected_updated_at: progress.minimumVersion });
      progress.minimumVersion = saved.updated_at;
    };
    if (minimumChanged && form.minimum === null) {
      await setMinimum();
    }
    if (form.notStocked !== (original?.notStocked ?? false)) {
      await stock.setNotStocked.call({ food_id: id, not_stocked: form.notStocked });
    }
    if (minimumChanged && form.minimum !== null) {
      await setMinimum();
    }
  }

  if (input.nutrition !== null && api.nutrition !== null) {
    await api.nutrition.setFoodValues.call({ food_id: id, expected_updated_at: input.nutrition.expected_updated_at, values: [...input.nutrition.values] });
  }
}

async function editFood(api: CatalogApi, input: SaveInput, original: Original, progress: Progress): Promise<void> {
  const { catalog } = api;
  const { id, form } = input;
  const food = original.view.food;
  const before = original.view.kind === "product" ? original.view.product : null;

  const brand = input.loose ? null : form.brand;
  const size = input.loose ? null : form.packageSize;
  const changed =
    form.name !== food.name ||
    form.density !== food.density_g_per_ml ||
    (before !== null && (brand !== before.brand || size !== before.package_size || input.loose !== before.loose));
  if (changed) {
    const updated = await catalog.updateFood.call({
      id,
      expected_updated_at: progress.foodVersion ?? versionOf(food),
      name: form.name,
      density: form.density,
      ...(before === null ? {} : { brand, package_size: size, loose: input.loose }),
    });
    progress.foodVersion = versionOf(updated.food);
  }
  progress.foodSaved = true;
}

/** The other cards: foods made in place (B16), renames, then the lines between them. Every write is repeat-safe. */
async function saveCards(api: CatalogApi, input: SaveInput, progress: Progress): Promise<void> {
  const { catalog } = api;
  const { created, renamed, added, removed } = input.changes;
  for (const node of created) {
    const name = cleanText(node.name);
    if (node.kind === "product") {
      const size = parseSize(node.packageSize);
      await catalog.createFood.call({ kind: "product", id: node.key, name, measure: node.measure, package_size: size.ok ? size.value : null, loose: false, parents: [] });
    } else {
      await catalog.createFood.call({ kind: "category", id: node.key, name, measure: node.measure, parents: [] });
    }
  }
  for (const node of renamed) {
    const version = progress.renameVersions.get(node.key) ?? node.version;
    if (version === null) {
      continue;
    }
    const updated = await catalog.updateFood.call({ id: node.key, expected_updated_at: version, name: cleanText(node.name) });
    progress.renameVersions.set(node.key, updated.food.updated_at);
  }
  // Removals first: turning two categories around would otherwise be refused as a loop while the old line still stood.
  for (const link of removed) {
    await catalog.removeMembership.call({ category_id: link.category, member_id: link.member });
  }
  for (const link of added) {
    await catalog.addMembership.call({ category_id: link.category, member_id: link.member });
  }
}
