// What the ai module needs from the catalog: the category names it may send, and nothing more.
import type { Catalog } from "@gramstock/catalog-contract/api";

export type CatalogForAi = Pick<Catalog, "listLowestCategories">;
