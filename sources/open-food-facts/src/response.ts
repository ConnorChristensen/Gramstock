// What Open Food Facts answers for one product (API v3.6, `GET /api/v3.6/product/{barcode}?fields=…`), checked with Zod where it arrives
// (ERD section 11) and then turned into the suggestion the household confirms (D3). Fields were read from real answers on 2026-12-22:
// a found product is 200 with `status: "success"` (or `success_with_warnings`, seen 2026-12-28), an unknown barcode is 404 with `result.id: "product_not_found"`, and a found
// product may hold nothing but its code, because volunteers fill the rest in.
import { z } from "zod";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { ProductSuggestion } from "@gramstock/shared/barcode-lookup";
import { Nutrition, nutritionOf } from "./nutrition.ts";

/** The fields asked for, besides the name in the household's language, which is `product_name_<language>`. */
export const FIELDS = ["code", "product_name", "lang", "brands", "product_quantity", "product_quantity_unit", "categories_tags", "countries_tags", "nutrition"] as const;

/** A text field that is missing, null or blank is "not known". */
const text = z
  .string()
  .nullish()
  .transform((value) => {
    const trimmed = value?.normalize("NFC").trim();
    return trimmed === undefined || trimmed === "" ? null : trimmed;
  });

/** A quantity is a number, or a number written as text; anything else is not known. */
const quantity = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((value) => {
    const number = typeof value === "string" ? (value.trim() === "" ? Number.NaN : Number(value)) : value;
    return number !== null && number !== undefined && Number.isFinite(number) && number > 0 ? number : null;
  });

export const FoundAnswer = z.object({
  // With warnings when, say, the code is padded to its normalised form, as every 12-digit one is: the product is there all the same.
  status: z.enum(["success", "success_with_warnings"]),
  product: z.looseObject({
    code: text,
    product_name: text,
    lang: text,
    brands: text,
    product_quantity: quantity,
    product_quantity_unit: text,
    categories_tags: z.array(z.string()).nullish(),
    // Extra to the product's identity: a shape this adapter doesn't know loses the values, never the rest.
    countries_tags: z.array(z.string()).nullish().catch(null),
    nutrition: Nutrition.nullish().catch(null),
  }),
});

export const NotFoundAnswer = z.object({
  status: z.literal("failure"),
  result: z.object({ id: z.literal("product_not_found") }),
});

/** The unit Open Food Facts normalises `product_quantity` to is `g` or `ml`; any other unit is left out rather than converted by guess. */
function measureOf(unit: string | null): Measure | null {
  return unit === "g" || unit === "ml" ? unit : null;
}

/** The first brand of a list written as "Ferrero, Nutella": the one the product is sold under is listed first. */
function firstBrand(brands: string | null): string | null {
  const first = brands?.split(",")[0]?.trim();
  return first === undefined || first === "" ? null : first;
}

/**
 * The suggestion for a found product, named in the household's language when the product has that name (L10).
 * `product_name_<language>` is read as a field of its own, so it is looked up in the loose object by key.
 */
export function suggestionOf(barcode: string, answer: z.infer<typeof FoundAnswer>, language: string): ProductSuggestion {
  const { product } = answer;
  const inHouseholdLanguage = text.parse(product[`product_name_${language}`]);
  const name = inHouseholdLanguage ?? product.product_name;
  const measure = product.product_quantity === null ? null : measureOf(product.product_quantity_unit);
  return {
    barcode,
    name,
    name_language: inHouseholdLanguage === null ? (name === null ? null : product.lang) : language,
    brand: firstBrand(product.brands),
    measure,
    package_size: measure === null ? null : product.product_quantity,
    category_tags: (product.categories_tags ?? []).filter((tag) => tag !== ""),
    nutrition: product.nutrition == null ? null : nutritionOf(product.nutrition, measureOf(product.product_quantity_unit), product.countries_tags ?? []),
  };
}
