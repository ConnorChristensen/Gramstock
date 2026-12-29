// The catalog's tables as Zod schemas (docs/features/b-foods/erd.md): what a storage adapter keeps and
// what the module reads back. Fields are snake_case as in the ERD, which is also how they travel as JSON.
// Only the fields built so far exist (no named portions, images or merging);
// each arrives with the requirement that needs it. Every row has created_at / updated_at
// (ERD rule 6.4).
import { z } from "zod";
import { Density } from "@gramstock/shared/amounts/density";
import { Grams } from "@gramstock/shared/amounts/gram";
import { Millilitres } from "@gramstock/shared/amounts/millilitre";
import { Measure } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { ExternalRefId, FoodId, PersonId } from "@gramstock/shared/ids";
import { normalizeText } from "@gramstock/shared/text";

/** B1: a product is a specific thing you buy; a category collects products and other categories. */
export const FoodKind = z.enum(["product", "category"]);
export type FoodKind = z.infer<typeof FoodKind>;

/** Text for a name: NFC, surrounding spaces removed, 1 to 200 characters, any script (L13). */
function nameText(longest: number) {
  return z
    .string()
    .transform((text) => normalizeText(text).trim())
    .pipe(z.string().min(1).max(longest));
}

/** A food's name as the household typed it. Searched in folded form (L12). */
export const FoodName = nameText(200).brand<"FoodName">();
export type FoodName = z.infer<typeof FoodName>;

/** A product's brand. */
export const ProductBrand = nameText(200).brand<"ProductBrand">();
export type ProductBrand = z.infer<typeof ProductBrand>;

/** A barcode as scanned or looked up: 1 to 64 characters without spaces. Saving one takes `SavedBarcode`, so a scan of anything else is simply unknown. */
export const Barcode = z
  .string()
  .transform((text) => text.trim())
  .pipe(z.string().regex(/^\S{1,64}$/u))
  .brand<"Barcode">();
export type Barcode = z.infer<typeof Barcode>;

/** B3: a barcode that may be saved: 8 to 14 digits. No check digit is enforced. */
export const SavedBarcode = Barcode.refine((barcode) => /^\d{8,14}$/u.test(barcode));

/** A setting that can flow down the tree, namespaced by module: `catalog.density`, `stock.shelf_life` (ERD section 7). */
export const SettingKey = z
  .string()
  .regex(/^[a-z][a-z0-9]*\.[a-z][a-z0-9_]*$/u)
  .brand<"SettingKey">();
export type SettingKey = z.infer<typeof SettingKey>;

/** Where a density came from (B8). Only `manual` is filled in until densities are looked up. */
export const DensitySource = z.enum(["usda_fdc", "fao_infoods", "manual"]);
export type DensitySource = z.infer<typeof DensitySource>;

/** B20: the categories every household has. A food is fruit or a vegetable by being inside one of them (I3). */
export const SpecialCategory = z.enum(["fruit", "vegetable"]);
export type SpecialCategory = z.infer<typeof SpecialCategory>;

/** catalog_food */
export const FoodRecord = z.object({
  id: FoodId,
  kind: FoodKind,
  name: FoodName,
  /** The unit every amount of this food is in. Never changes in this slice (B14 comes later). */
  measure: Measure,
  /** B8: g per ml, the food's own; null when not set, and then a category's may apply (B6). */
  density_g_per_ml: Density.nullable().default(null),
  density_source: DensitySource.nullable().default(null),
  /** B20: which special category this is, null for every other food. It never changes, and such a category can't be deleted. */
  special: SpecialCategory.nullable().default(null),
  /** Set when archived (ERD rule 6.3): the food stays readable but leaves lists and pickers. */
  archived_at: Timestamp.nullable(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type FoodRecord = z.infer<typeof FoodRecord>;

/** catalog_product: the extra fields of a food whose kind is `product`. */
export const ProductRecord = z.object({
  food_id: FoodId,
  brand: ProductBrand.nullable(),
  /** In the food's measure: grams when the food is in g, millilitres when in ml. Null for loose products bought by weight. */
  package_size: z.union([Grams, Millilitres]).nullable(),
  /** B4: no barcode or brand. */
  loose: z.boolean(),
  /** The finished output of a recipe (E1): the recipes module made it, and only it renames or archives it. */
  prepared: z.boolean(),
  /** False for the dish of one planned meal (F14): the food list, the pickers and the duplicate check leave it out. */
  listed: z.boolean(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type ProductRecord = z.infer<typeof ProductRecord>;

/** catalog_membership: an edge from a category to a food inside it (B2). */
export const MembershipRecord = z.object({
  category_id: FoodId,
  member_id: FoodId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type MembershipRecord = z.infer<typeof MembershipRecord>;

/** catalog_barcode: unique (B3). It only names a product: a scan adds one package of the product's size. */
export const BarcodeRecord = z.object({
  barcode: Barcode,
  product_id: FoodId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type BarcodeRecord = z.infer<typeof BarcodeRecord>;

/** Where a food was filled in from. */
export const ExternalSource = z.enum(["open_food_facts", "usda_fdc"]);
export type ExternalSource = z.infer<typeof ExternalSource>;

/** catalog_external_ref: where a food's data was pre-filled from (B13). One row per food, source and ID there. */
export const ExternalRefRecord = z.object({
  id: ExternalRefId,
  food_id: FoodId,
  source: ExternalSource,
  /** The barcode, or the FoodData Central ID. */
  external_id: z.string().min(1).max(64),
  /** The language of the name taken from the source, when it isn't the household's (L10). */
  name_language: z.string().min(1).max(35).nullable(),
  /** The source's category codes, used to suggest categories (D3), shelf life (C3) and food group (I3). */
  source_categories: z.array(z.string().min(1).max(200)).max(500).nullable(),
  fetched_at: Timestamp,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type ExternalRefRecord = z.infer<typeof ExternalRefRecord>;

/** catalog_inheritance_choice: the household's pick when categories at the same distance disagree (B6). */
export const InheritanceChoiceRecord = z.object({
  food_id: FoodId,
  setting_key: SettingKey,
  winning_category_id: FoodId,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type InheritanceChoiceRecord = z.infer<typeof InheritanceChoiceRecord>;

/** B19: how a person wants products shown. It must hold `{name}`, so that products can be told apart. */
export const ProductNameFormat = z
  .string()
  .transform((text) => normalizeText(text).trim())
  .pipe(z.string().max(200).refine((text) => text.includes("{name}"), "name_placeholder_missing"));

/** catalog_person_settings: what one person chose for the catalog. */
export const PersonSettingsRecord = z.object({
  person_id: PersonId,
  product_name_format: ProductNameFormat,
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type PersonSettingsRecord = z.infer<typeof PersonSettingsRecord>;
