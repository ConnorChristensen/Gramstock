// What stock needs from the catalog, and nothing more (ERD section 4: stock needs catalog). It is the part
// of the catalog's contract interface stock calls, so the host can wire the real catalog (or a client for
// it) and a test can wire a small fake. Stock never imports the catalog's code.
import type { Catalog } from "@gramstock/catalog-contract/api";

export type CatalogForStock = Pick<Catalog, "getFood" | "getFoods" | "findByBarcode" | "ancestors" | "descendants" | "inheritanceChoices" | "densities">;
