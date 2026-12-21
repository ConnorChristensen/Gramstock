// Typed clients of the module APIs, made from the contracts. The browser calls `/api/...` on the web app's own
// address (a rewrite in next.config.ts sends it to the host); the Next.js server calls the host directly.
import { createORPCClient } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import type { StockApi } from "@gramstock/stock-ui/api";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { stockContract } from "@gramstock/stock-contract/routes";

/** `baseUrl` is read when a request is made, so a component can build the clients while it renders on the server, where `window` does not exist. */
export function createApi(baseUrl: () => string): StockApi {
  const catalog: ContractRouterClient<typeof catalogContract> = createORPCClient(new OpenAPILink(catalogContract, { url: () => `${baseUrl()}/catalog` }));
  const stock: ContractRouterClient<typeof stockContract> = createORPCClient(new OpenAPILink(stockContract, { url: () => `${baseUrl()}/stock` }));
  return { catalog: createTanstackQueryUtils(catalog), stock: createTanstackQueryUtils(stock) };
}

/** Where the Next.js server finds the host. */
export function hostUrl(): string {
  return process.env["GRAMSTOCK_HOST_URL"] ?? "http://127.0.0.1:3000";
}
