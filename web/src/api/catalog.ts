// A typed client of the catalog's HTTP API, made from the contract. The browser calls `/api/...` on the
// web app's own address (a rewrite in next.config.ts sends it to the host); the Next.js server calls the host directly.
import type { ContractRouterClient } from "@orpc/contract";
import { createORPCClient } from "@orpc/client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { catalogContract } from "@gramstock/catalog-contract/routes";

/** `baseUrl` is read when a request is made, so a component can build the client while it renders on the server, where `window` does not exist. */
export function catalogClient(baseUrl: () => string) {
  const link = new OpenAPILink(catalogContract, { url: () => `${baseUrl()}/catalog` });
  const client: ContractRouterClient<typeof catalogContract> = createORPCClient(link);
  return { client, queries: createTanstackQueryUtils(client) };
}
