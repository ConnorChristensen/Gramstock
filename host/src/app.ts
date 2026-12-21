// The host's HTTP surface: each module's API mounted under its name (`/catalog`, `/stock`), the merged
// household event feed (`/events`, ERD section 12) and the module registry (`/modules`). The host is the
// only place that knows which modules are installed and who is asking: it builds the request context for
// each call (`contextOf`, development mode today, sign-in later) and hands it to the module's router.
// Errors keep the shape oRPC gives refusals everywhere: `{ defined, code, status, message, data }`, where
// `data` is the module's code and typed parameters, never a sentence the UI would show.
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { SmartCoercionPlugin } from "@orpc/json-schema";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import { catalogRefusals, refusalNameOf as catalogRefusalName } from "@gramstock/catalog-contract/routes";
import type { CatalogModule } from "@gramstock/catalog/catalog";
import { createCatalogRouter, refuseInvalidInput as refuseInvalidCatalogInput } from "@gramstock/catalog/router";
import { StockFailure } from "@gramstock/stock-contract/errors";
import { refusalNameOf as stockRefusalName, stockRefusals } from "@gramstock/stock-contract/routes";
import type { StockModule } from "@gramstock/stock/stock";
import { createStockRouter, refuseInvalidInput as refuseInvalidStockInput } from "@gramstock/stock/router";
import { MAX_EVENTS_PER_PAGE } from "@gramstock/shared/events";
import { EventId } from "@gramstock/shared/ids";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import type { RequestContext } from "@gramstock/shared/request-context";
import type { HostDatabase } from "./database.ts";
import { listModules } from "./registry.ts";

export interface AppDependencies {
  readonly db: HostDatabase;
  readonly catalog: CatalogModule;
  readonly stock: StockModule;
  /** Who is making this request (ERD section 12). Development mode answers with one fixed household and person. */
  readonly contextOf: (request: Request) => Promise<RequestContext>;
}

/** The query of `GET /events`: events after one, at most `limit`. */
const EventsQuery = z.object({
  after: EventId.optional(),
  limit: z.coerce.number().pipe(z.int().min(1).max(MAX_EVENTS_PER_PAGE)).default(100),
});

type ErrorStatus = 400 | 403 | 404 | 409 | 422 | 500;

/** An error body in the shape oRPC gives its refusals, so a client reads every error the same way. */
function errorBody(code: string, status: ErrorStatus, data: unknown, defined: boolean) {
  const message = status === 500 ? "Internal server error" : code;
  return { defined, code, status, message, ...(data === undefined ? {} : { data }) };
}

function refusalOf(error: unknown): { name: string; status: 400 | 403 | 404 | 409 | 422; data: unknown } | null {
  if (error instanceof CatalogFailure) {
    const name = catalogRefusalName(error.error);
    return { name, status: catalogRefusals[name].status, data: error.error };
  }
  if (error instanceof StockFailure) {
    const name = stockRefusalName(error.error);
    return { name, status: stockRefusals[name].status, data: error.error };
  }
  return null;
}

export function createApp(deps: AppDependencies): Hono {
  const { db, catalog, stock, contextOf } = deps;
  // A query string holds only text: the plugin reads "7" as the number and "true" as the boolean where the schema says so.
  const catalogHandler = new OpenAPIHandler(createCatalogRouter(catalog), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidCatalogInput],
  });
  const stockHandler = new OpenAPIHandler(createStockRouter(stock), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidStockInput],
  });

  const app = new Hono();

  async function serve(c: Context, handler: typeof catalogHandler | typeof stockHandler, prefix: "/catalog" | "/stock") {
    const request = await contextOf(c.req.raw);
    const { matched, response } = await handler.handle(c.req.raw, { prefix, context: { request } });
    return matched ? response : c.json(errorBody("NOT_FOUND", 404, undefined, false), 404);
  }

  app.all("/catalog/*", (c) => serve(c, catalogHandler, "/catalog"));
  app.all("/stock/*", (c) => serve(c, stockHandler, "/stock"));

  app.get("/modules", (c) => c.json(listModules(db)));

  app.get("/events", async (c) => {
    const query = EventsQuery.safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
    if (!query.success) {
      const invalid = invalidInputOf(query.error);
      return c.json(errorBody("BAD_REQUEST", 400, { code: "invalid_input", field: invalid?.field ?? "", reason: invalid?.reason ?? "invalid" }, true), 400);
    }
    const request = await contextOf(c.req.raw);
    const input = { after: query.data.after ?? null, limit: query.data.limit };
    try {
      // Each module's events come oldest first, so the oldest `limit` of both together are the first `limit` of the merge.
      const [fromCatalog, fromStock] = await Promise.all([catalog.listEvents(request, input), stock.listEvents(request, input)]);
      const merged = [...fromCatalog, ...fromStock].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, input.limit);
      return c.json(merged);
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal === null) {
        throw error;
      }
      return c.json(errorBody(refusal.name, refusal.status, refusal.data, true), refusal.status);
    }
  });

  app.notFound((c) => c.json(errorBody("NOT_FOUND", 404, undefined, false), 404));
  app.onError((error, c) => {
    console.error(error);
    return c.json(errorBody("INTERNAL_SERVER_ERROR", 500, undefined, false), 500);
  });
  return app;
}
