// What the ai module needs from the catalog: the categories it may send, and what a food found by name is measured in.
import type { Catalog } from "@gramstock/catalog-contract/api";
import type { Measure } from "@gramstock/shared/amounts/shared";
import type { FoodId } from "@gramstock/shared/ids";
import type { RequestContext } from "@gramstock/shared/request-context";

export interface CatalogForAi extends Pick<Catalog, "listCategories"> {
  getFoods(context: RequestContext, input: { ids: FoodId[] }): Promise<readonly { readonly food: { readonly id: FoodId; readonly measure: Measure } }[]>;
}
