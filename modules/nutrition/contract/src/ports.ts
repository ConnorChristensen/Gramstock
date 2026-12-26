// What nutrition asks of other modules, and nothing more (ERD section 4: it needs catalog and identity, and can use stock). The host wires
// the real ones; nutrition never imports their code.
import type { Catalog } from "@gramstock/catalog-contract/api";
import type { Identity } from "@gramstock/identity-contract/api";
import type { Stock } from "@gramstock/stock-contract/api";

export type CatalogForNutrition = Pick<Catalog, "getFoods" | "listFoods" | "descendants" | "densities">;
export type IdentityForNutrition = Pick<Identity, "listPeople" | "getHousehold">;
/** Optional: without it a category's range covers every product inside it (B5a). */
export type StockForNutrition = Pick<Stock, "inStockProducts">;
