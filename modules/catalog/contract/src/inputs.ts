// What callers send the catalog and what it returns, as Zod schemas. The module parses every input with
// these before using it. Optional fields are optional on input and always present on output.
// Amounts are plain numbers in g or ml with at most 3 decimals (ERD section 9); the module turns them
// into the unit of the food's measure and refuses anything else.
import { z } from "zod";
import { Density } from "@gramstock/shared/amounts/density";
import { Measure } from "@gramstock/shared/amounts/shared";
import { Timestamp } from "@gramstock/shared/dates";
import { FoodId } from "@gramstock/shared/ids";
import {
  Barcode,
  BarcodeRecord,
  ExternalRefRecord,
  ProductNameFormat,
  FoodName,
  FoodRecord,
  ProductBrand,
  ProductRecord,
  SavedBarcode,
  SettingKey,
} from "./records.ts";

/** Where a new food goes (B2, B16): into an existing category, or into a category created in the same call. */
export const ParentRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("existing"), id: FoodId }),
  /** B16: the new category takes the measure of the food it is created for. */
  z.object({ kind: z.literal("new"), id: FoodId, name: FoodName }),
]);
export type ParentRef = z.infer<typeof ParentRef>;

/** B1, B16, B17. The ID is chosen by the caller, so sending the same request twice changes nothing (ERD rule 6.8). */
export const CreateFoodInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("product"),
    id: FoodId,
    name: FoodName,
    measure: Measure,
    brand: ProductBrand.nullable().default(null),
    /** In g or ml as the measure says; null for loose products bought by weight. */
    package_size: z.number().nullable().default(null),
    loose: z.boolean().default(false),
    /** B8: g per ml, up to 3 decimals. */
    density: z.number().nullable().default(null),
    parents: z.array(ParentRef).default([]),
  }),
  z.object({
    kind: z.literal("category"),
    id: FoodId,
    name: FoodName,
    measure: Measure,
    density: z.number().nullable().default(null),
    parents: z.array(ParentRef).default([]),
  }),
]);
export type CreateFoodInput = z.input<typeof CreateFoodInput>;
export type CreateFoodCommand = z.output<typeof CreateFoodInput>;

/** An edit of what the user typed (ERD rule 6.12). A field left out is unchanged; `null` clears brand, package size or density. */
export const UpdateFoodInput = z.object({
  id: FoodId,
  /** The `updated_at` the caller read; refused with `changed_since_read` if the food has changed since. */
  expected_updated_at: Timestamp,
  name: FoodName.optional(),
  brand: ProductBrand.nullable().optional(),
  package_size: z.number().nullable().optional(),
  loose: z.boolean().optional(),
  density: z.number().nullable().optional(),
});
export type UpdateFoodInput = z.input<typeof UpdateFoodInput>;
export type UpdateFoodCommand = z.output<typeof UpdateFoodInput>;

/** E1: the dish of a recipe, made or renamed by the recipes module. The dish is a loose product in grams. */
/** `listed` is decided when the dish is made; saving it again doesn't change it. */
export const SaveDishInput = z.object({ id: FoodId, name: FoodName, listed: z.boolean().default(true) });
export type SaveDishInput = z.input<typeof SaveDishInput>;

export const FoodIdInput = z.object({ id: FoodId });
export type FoodIdInput = z.input<typeof FoodIdInput>;

/** B10, D13: several foods at once, so a screen with hundreds of rows makes one call, not one per row. */
export const GetFoodsInput = z.object({ ids: z.array(FoodId).max(5000) });
export type GetFoodsInput = z.input<typeof GetFoodsInput>;

export const MembershipInput = z.object({ category_id: FoodId, member_id: FoodId });
export type MembershipInput = z.input<typeof MembershipInput>;

export const SetBarcodeInput = z.object({
  barcode: SavedBarcode,
  product_id: FoodId,
});
export type SetBarcodeInput = z.input<typeof SetBarcodeInput>;

export const ReplaceBarcodeInput = z.object({
  product_id: FoodId,
  /** The one replaced. */
  barcode: Barcode,
  replacement: SavedBarcode,
});
export type ReplaceBarcodeInput = z.input<typeof ReplaceBarcodeInput>;

export const BarcodeInput = z.object({ barcode: Barcode });
export type BarcodeInput = z.input<typeof BarcodeInput>;

/** Where a food was filled in from. Sending the same again changes nothing. */
export const SetExternalRefInput = z.object({
  food_id: FoodId,
  source: ExternalRefRecord.shape.source,
  external_id: ExternalRefRecord.shape.external_id,
  name_language: ExternalRefRecord.shape.name_language.default(null),
  source_categories: ExternalRefRecord.shape.source_categories.default(null),
});
export type SetExternalRefInput = z.input<typeof SetExternalRefInput>;

export const ChooseInheritanceInput = z.object({
  food_id: FoodId,
  setting_key: SettingKey,
  winning_category_id: FoodId,
});
export type ChooseInheritanceInput = z.input<typeof ChooseInheritanceInput>;

export const ClearInheritanceInput = z.object({ food_id: FoodId, setting_key: SettingKey });
export type ClearInheritanceInput = z.input<typeof ClearInheritanceInput>;

export const FindDuplicatesInput = z.object({ name: FoodName });
export type FindDuplicatesInput = z.input<typeof FindDuplicatesInput>;

/** B15: a product as it would be saved, to ask whether another one is the same. */
export const FindSameProductInput = z.object({
  /** The product being edited, or the ID chosen for a new one. */
  id: FoodId,
  name: FoodName,
  measure: Measure,
  brand: ProductBrand.nullable().default(null),
  package_size: z.number().nullable().default(null),
  loose: z.boolean().default(false),
});
export type FindSameProductInput = z.input<typeof FindSameProductInput>;

/**
 * C2a: what a new product is like, to suggest a shelf life from: the Open Food Facts categories of its barcode, and
 * the categories it is put in.
 */
export const LikeProductsInput = z.object({
  source_categories: z.array(z.string().min(1).max(200)).max(500).default([]),
  category_ids: z.array(FoodId).max(500).default([]),
});
export type LikeProductsInput = z.input<typeof LikeProductsInput>;

/** C2a: neither list holds a deleted product or a dish. */
export const LikeProducts = z.object({
  /** The products that have the new one's narrowest Open Food Facts category. */
  alike: z.array(FoodId),
  /** The products directly in one of the categories, once for each. */
  members: z.array(z.object({ food_id: FoodId, category_id: FoodId })),
});
export type LikeProducts = z.infer<typeof LikeProducts>;

/** B10: the children of one category, or the top level when `category_id` is null or left out. */
export const BrowseInput = z.object({ category_id: FoodId.nullable().default(null) });
export type BrowseInput = z.input<typeof BrowseInput>;

/**
 * B6, B8: the density that applies to a food. Its own, else that of the nearest categories that set one. Categories
 * that disagree give neither value, and there is no pick between them. Where nothing gives one, `density` is the default, 1 g/ml (B8a).
 */
export const DensityView = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("own"), food_id: FoodId, density: Density }),
  z.object({ kind: z.literal("inherited"), food_id: FoodId, density: Density, from: FoodId }),
  z.object({ kind: z.literal("conflict"), food_id: FoodId, density: Density, candidates: z.array(z.object({ category_id: FoodId, density: Density })) }),
  z.object({ kind: z.literal("unset"), food_id: FoodId, density: Density }),
]);
export type DensityView = z.infer<typeof DensityView>;

/** A food as returned: a product with its extra fields, or a category. */
export const FoodView = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product"), food: FoodRecord, product: ProductRecord }),
  z.object({ kind: z.literal("category"), food: FoodRecord }),
]);
export type FoodView = z.infer<typeof FoodView>;

/** A barcode lookup: the barcode row and the product it belongs to. */
export const BarcodeMatch = z.object({ barcode: BarcodeRecord, product: FoodView });
export type BarcodeMatch = z.infer<typeof BarcodeMatch>;

/** B19: the asking person's catalog settings. Someone who never changed them has `updated_at` null and the defaults. */
export const PersonSettingsView = z.object({ product_name_format: ProductNameFormat, updated_at: Timestamp.nullable() });
export type PersonSettingsView = z.infer<typeof PersonSettingsView>;

export const UpdatePersonSettingsInput = z.object({
  /** The `updated_at` the caller read, or null if the person had no settings yet. */
  expected_updated_at: Timestamp.nullable(),
  product_name_format: ProductNameFormat,
});
export type UpdatePersonSettingsInput = z.input<typeof UpdatePersonSettingsInput>;

/** K6: a category with no other category inside it, by its name only. */
export const LowestCategory = z.object({ id: FoodId, name: z.string() });
export type LowestCategory = z.infer<typeof LowestCategory>;
