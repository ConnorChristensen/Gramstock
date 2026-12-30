// What shopping asks of the catalog, by its contract.
import type { Catalog } from "@gramstock/catalog-contract/api";

export type CatalogForShopping = Pick<Catalog, "getFood">;
