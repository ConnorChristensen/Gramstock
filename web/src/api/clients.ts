// Typed clients of the module APIs, made from the contracts. The browser calls `/api/...` on the web app's own
// address (a rewrite in next.config.ts sends it to the host); the Next.js server calls the host directly.
import { createORPCClient } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { AiApi } from "@gramstock/ai-ui/api";
import type { CatalogApi } from "@gramstock/catalog-ui/api";
import type { IdentityApi } from "@gramstock/identity-ui/api";
import type { NutritionApi } from "@gramstock/nutrition-ui/api";
import type { PlannerApi } from "@gramstock/planner-ui/api";
import type { RecipesApi } from "@gramstock/recipes-ui/api";
import type { ShoppingApi } from "@gramstock/shopping-ui/api";
import type { TodayApi } from "@gramstock/today-ui/api";
import type { StockApi } from "@gramstock/stock-ui/api";
import { aiContract } from "@gramstock/ai-contract/routes";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { identityContract } from "@gramstock/identity-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { plannerContract } from "@gramstock/planner-contract/routes";
import { recipesContract } from "@gramstock/recipes-contract/routes";
import { shoppingContract } from "@gramstock/shopping-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";
import { searchFoods } from "../lookup/search-foods.ts";
import { SCANNER_PATH, ScannerState, type ScanMode } from "@gramstock/shared/scanner";

/** `baseUrl` is read when a request is made, so a component can build the clients while it renders on the server, where `window` does not exist. */
export function createApi(baseUrl: () => string): StockApi & CatalogApi & RecipesApi & IdentityApi & PlannerApi & NutritionApi & TodayApi & ShoppingApi & AiApi {
  const identity: ContractRouterClient<typeof identityContract> = createORPCClient(new OpenAPILink(identityContract, { url: () => `${baseUrl()}/identity` }));
  const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: () => `${baseUrl()}/catalog` }));
  const stock: ContractRouterClient<typeof stockContract> = createORPCClient(new OpenAPILink(stockContract, { url: () => `${baseUrl()}/stock` }));
  const recipes: ContractRouterClient<typeof recipesContract> = createORPCClient(new OpenAPILink(recipesContract, { url: () => `${baseUrl()}/recipes` }));
  const planner: ContractRouterClient<typeof plannerContract> = createORPCClient(new OpenAPILink(plannerContract, { url: () => `${baseUrl()}/planner` }));
  const nutrition: ContractRouterClient<typeof nutritionContract> = createORPCClient(new OpenAPILink(nutritionContract, { url: () => `${baseUrl()}/nutrition` }));
  const shopping: ContractRouterClient<typeof shoppingContract> = createORPCClient(new OpenAPILink(shoppingContract, { url: () => `${baseUrl()}/shopping` }));
  const ai: ContractRouterClient<typeof aiContract> = createORPCClient(new OpenAPILink(aiContract, { url: () => `${baseUrl()}/ai` }));
  // The planner's, shopping's and nutrition's cache keys carry their names: `getSettings` and the like are words another module may use too.
  return { nutrition: createTanstackQueryUtils(nutrition, { path: ["nutrition"] }), planner: createTanstackQueryUtils(planner, { path: ["planner"] }), identity: createTanstackQueryUtils(identity), catalog: createTanstackQueryUtils(catalog), stock: createTanstackQueryUtils(stock), recipes: createTanstackQueryUtils(recipes), shopping: createTanstackQueryUtils(shopping, { path: ["shopping"] }), ai: createTanstackQueryUtils(ai, { path: ["ai"] }), scanner: scannerClient(baseUrl), foodSearch: (text) => searchFoods(baseUrl(), text) };
}

/** The phone scanner is the host's own, not a module's, so it has no contract client. */
function scannerClient(baseUrl: () => string): StockApi["scanner"] {
  const call = async (method: string, path: string, body?: { mode: ScanMode }) => {
    const response = await fetch(`${baseUrl()}${SCANNER_PATH}${path}`, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    if (!response.ok) {
      throw new Error(`scanner: ${String(response.status)}`);
    }
    return ScannerState.parse(await response.json());
  };
  return {
    state: () => call("GET", ""),
    setMode: (mode) => call("PUT", "/mode", { mode }),
    dismiss: (id) => call("DELETE", `/waiting/${encodeURIComponent(id)}`),
  };
}

/** Where the Next.js server finds the host. */
export function hostUrl(): string {
  return process.env["GRAMSTOCK_BACKEND_URL"] ?? "http://127.0.0.1:3000";
}
