// The host's HTTP surface: each module's API mounted under its name (`/identity`, `/catalog`, `/stock`, `/recipes`, `/nutrition`, `/planner`, `/shopping`, `/ai`), the merged
// event feed (`/events`, ERD section 12), the phone scanner (`/scanner`, D17), the module registry (`/modules`) and
// signing in (`/auth`, A1). The host is the only place that knows which modules are installed and who is asking: it
// builds the request context for each call (`contextOf`, from the session cookie) and hands it to the module's router.
// Every route needs a session but those of `OPEN_AUTH_ROUTES`, checked before any route is matched, so a new one can't
// be forgotten.
// Errors keep the shape oRPC gives refusals everywhere: `{ defined, code, status, message, data }`, where
// `data` is the module's code and typed parameters, never a sentence the UI would show.
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { SmartCoercionPlugin } from "@orpc/json-schema";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { Hono } from "hono";
import type { Context } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { AiFailure } from "@gramstock/ai-contract/errors";
import { aiRefusals, refusalNameOf as aiRefusalName } from "@gramstock/ai-contract/routes";
import type { AiModule } from "@gramstock/ai/ai";
import { createAiRouter, refuseInvalidInput as refuseInvalidAiInput } from "@gramstock/ai/router";
import { CatalogFailure } from "@gramstock/catalog-contract/errors";
import { catalogRefusals, refusalNameOf as catalogRefusalName } from "@gramstock/catalog-contract/routes";
import type { CatalogModule } from "@gramstock/catalog/catalog";
import { createCatalogRouter, refuseInvalidInput as refuseInvalidCatalogInput } from "@gramstock/catalog/router";
import { IdentityFailure } from "@gramstock/identity-contract/errors";
import { identityRefusals, refusalNameOf as identityRefusalName } from "@gramstock/identity-contract/routes";
import type { IdentityModule } from "@gramstock/identity/identity";
import { createIdentityRouter, refuseInvalidInput as refuseInvalidIdentityInput } from "@gramstock/identity/router";
import { NutritionFailure } from "@gramstock/nutrition-contract/errors";
import { nutritionRefusals, refusalNameOf as nutritionRefusalName } from "@gramstock/nutrition-contract/routes";
import type { NutritionModule } from "@gramstock/nutrition/nutrition";
import { createNutritionRouter, refuseInvalidInput as refuseInvalidNutritionInput } from "@gramstock/nutrition/router";
import { PlannerFailure } from "@gramstock/planner-contract/errors";
import type { MealWorkflows } from "@gramstock/planner-contract/meal-workflows";
import { plannerRefusals, refusalNameOf as plannerRefusalName } from "@gramstock/planner-contract/routes";
import type { PlannerModule } from "@gramstock/planner/planner";
import { createPlannerRouter, refuseInvalidInput as refuseInvalidPlannerInput } from "@gramstock/planner/router";
import type { CookWorkflows } from "@gramstock/recipes-contract/cook-workflows";
import { RecipesFailure } from "@gramstock/recipes-contract/errors";
import { recipesRefusals, refusalNameOf as recipesRefusalName } from "@gramstock/recipes-contract/routes";
import type { RecipesModule } from "@gramstock/recipes/recipes";
import { createRecipesRouter, refuseInvalidInput as refuseInvalidRecipesInput } from "@gramstock/recipes/router";
import { ShoppingFailure } from "@gramstock/shopping-contract/errors";
import { refusalNameOf as shoppingRefusalName, shoppingRefusals } from "@gramstock/shopping-contract/routes";
import type { ShoppingModule } from "@gramstock/shopping/shopping";
import { createShoppingRouter, refuseInvalidInput as refuseInvalidShoppingInput } from "@gramstock/shopping/router";
import { StockFailure } from "@gramstock/stock-contract/errors";
import { refusalNameOf as stockRefusalName, stockRefusals } from "@gramstock/stock-contract/routes";
import type { StockModule } from "@gramstock/stock/stock";
import { createStockRouter, refuseInvalidInput as refuseInvalidStockInput } from "@gramstock/stock/router";
import { BARCODE_LOOKUP_PATH, type BarcodeLookupPort } from "@gramstock/shared/barcode-lookup";
import { MAX_EVENTS_PER_PAGE } from "@gramstock/shared/events";
import { FOOD_LOOKUP_PATH, type FoodLookupPort } from "@gramstock/shared/food-lookup";
import { EventId } from "@gramstock/shared/ids";
import { SCANNER_PATH } from "@gramstock/shared/scanner";
import { AUTH_PATH } from "@gramstock/identity-contract/auth";
import { invalidInputOf } from "@gramstock/shared/invalid-input";
import { cursorAt, cursorIsTooOld, LIVE_PATH } from "@gramstock/shared/live";
import type { RequestContext } from "@gramstock/shared/request-context";
import { authRoutes, OPEN_AUTH_ROUTES } from "./auth-routes.ts";
import type { HostDatabase } from "./database.ts";
import { Unauthenticated } from "./sessions.ts";
import { followEvents } from "./live.ts";
import { createScanner, scannerRoutes } from "./scanner.ts";
import { createScannerKey } from "./scanner-key.ts";
import type { LiveTiming } from "./live.ts";
import { listModules } from "./registry.ts";

export interface AppDependencies {
  readonly db: HostDatabase;
  readonly identity: IdentityModule;
  readonly catalog: CatalogModule;
  readonly stock: StockModule;
  readonly recipes: RecipesModule;
  readonly nutrition: NutritionModule;
  readonly planner: PlannerModule;
  readonly shopping: ShoppingModule;
  readonly ai: AiModule;
  /** Cooking, eating and undo, which span stock, recipes and the planner (ERD section 12). */
  readonly workflows: CookWorkflows & MealWorkflows;
  /** Where a barcode the catalog doesn't know is looked up (D3). */
  readonly lookup: BarcodeLookupPort;
  /** Where a food's nutrition is searched by name (B4). */
  readonly foodLookup: FoodLookupPort;
  /** Who is making this request (ERD section 12); throws `Unauthenticated` without a session. */
  readonly contextOf: (request: Request) => Promise<RequestContext>;
  /** The same, read again for a stream that stays open: null once the session is gone. */
  readonly recheck?: (request: Request) => Promise<RequestContext | null>;
  /** The session cookie to send again, if this request moved the session's expiry. */
  readonly renewal?: (request: Request) => Promise<string | null>;
  /** Where the app is opened. */
  readonly publicUrl?: string;
  /** How the live stream looks for changes. Tests make it quick. */
  readonly liveTiming?: LiveTiming;
  /** The time, in milliseconds. Tests set it. */
  readonly now?: () => number;
}

/** A change shows on every open screen within a few seconds (J8): one second to notice it, and a comment line when quiet so nothing in between closes the connection. */
const DEFAULT_LIVE_TIMING: LiveTiming = { pollMilliseconds: 1000, heartbeatMilliseconds: 5000, sessionCheckMilliseconds: 3000 };

/** The query of `GET /events`: events after one, at most `limit`. */
const EventsQuery = z.object({
  after: EventId.optional(),
  limit: z.coerce.number().pipe(z.int().min(1).max(MAX_EVENTS_PER_PAGE)).default(100),
});

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 500;

/**
 * Whether a change may come from where it did: not from another website. A browser says where with `Origin`; it must
 * be the app's address, or the address the request itself was sent to (which the web app passes on), so that the app
 * works by every name it is opened under. Without `Origin` it is not a browser's cross-site request.
 */
function fromHere(request: Request, publicUrl: string): boolean {
  const origin = request.headers.get("origin");
  if (request.method === "GET" || request.method === "HEAD" || origin === null || origin === new URL(publicUrl).origin) {
    return true;
  }
  const sentTo = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? request.headers.get("host") ?? new URL(request.url).host;
  return URL.canParse(origin) && new URL(origin).host === sentTo;
}

/** What is logged of a bug. A failed query carries its values, which may be hashes, so only its cause is kept. */
function loggable(error: Error): unknown {
  return "params" in error ? (error.cause ?? "a database query failed") : error;
}

/** An error body in the shape oRPC gives its refusals, so a client reads every error the same way. */
function errorBody(code: string, status: ErrorStatus, data: unknown, defined: boolean) {
  const message = status === 500 ? "Internal server error" : code;
  return { defined, code, status, message, ...(data === undefined ? {} : { data }) };
}

function refusalOf(error: unknown): { name: string; status: 400 | 403 | 404 | 409 | 422; data: unknown } | null {
  if (error instanceof IdentityFailure) {
    const name = identityRefusalName(error.error);
    return { name, status: identityRefusals[name].status, data: error.error };
  }
  if (error instanceof CatalogFailure) {
    const name = catalogRefusalName(error.error);
    return { name, status: catalogRefusals[name].status, data: error.error };
  }
  if (error instanceof StockFailure) {
    const name = stockRefusalName(error.error);
    return { name, status: stockRefusals[name].status, data: error.error };
  }
  if (error instanceof RecipesFailure) {
    const name = recipesRefusalName(error.error);
    return { name, status: recipesRefusals[name].status, data: error.error };
  }
  if (error instanceof NutritionFailure) {
    const name = nutritionRefusalName(error.error);
    return { name, status: nutritionRefusals[name].status, data: error.error };
  }
  if (error instanceof PlannerFailure) {
    const name = plannerRefusalName(error.error);
    return { name, status: plannerRefusals[name].status, data: error.error };
  }
  if (error instanceof ShoppingFailure) {
    const name = shoppingRefusalName(error.error);
    return { name, status: shoppingRefusals[name].status, data: error.error };
  }
  if (error instanceof AiFailure) {
    const name = aiRefusalName(error.error);
    return { name, status: aiRefusals[name].status, data: error.error };
  }
  return null;
}

export function createApp(deps: AppDependencies): Hono {
  const { db, identity, catalog, stock, recipes, nutrition, planner, shopping, ai, workflows, lookup, foodLookup, contextOf } = deps;
  const liveTiming = deps.liveTiming ?? DEFAULT_LIVE_TIMING;
  const now = deps.now ?? Date.now;
  const publicUrl = deps.publicUrl ?? "http://127.0.0.1:3001";
  const recheck = deps.recheck ?? contextOf;
  const renewal = deps.renewal ?? (() => Promise.resolve(null));
  // A query string holds only text: the plugin reads "7" as the number and "true" as the boolean where the schema says so.
  const identityHandler = new OpenAPIHandler(createIdentityRouter(identity), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidIdentityInput],
  });
  const catalogHandler = new OpenAPIHandler(createCatalogRouter(catalog), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidCatalogInput],
  });
  const stockHandler = new OpenAPIHandler(createStockRouter(stock), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidStockInput],
  });
  const recipesHandler = new OpenAPIHandler(createRecipesRouter(recipes, workflows), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidRecipesInput],
  });
  const nutritionHandler = new OpenAPIHandler(createNutritionRouter(nutrition), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidNutritionInput],
  });
  const plannerHandler = new OpenAPIHandler(createPlannerRouter(planner, workflows), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidPlannerInput],
  });
  const shoppingHandler = new OpenAPIHandler(createShoppingRouter(shopping), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidShoppingInput],
  });
  const aiHandler = new OpenAPIHandler(createAiRouter(ai), {
    plugins: [new SmartCoercionPlugin({ schemaConverters: [new ZodToJsonSchemaConverter()] })],
    clientInterceptors: [refuseInvalidAiInput],
  });
  /** Every installed module's events are read the same way. */
  const eventSources = [identity, catalog, stock, recipes, nutrition, planner, shopping, ai];

  /** The installed modules' events after one, oldest first. Each module's come oldest first, so the oldest `limit` of them all are the first `limit` of the merge. */
  async function readEvents(request: RequestContext, input: { after: EventId | null; limit: number }) {
    const perModule = await Promise.all(eventSources.map((module) => module.listEvents(request, input)));
    return perModule
      .flat()
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .slice(0, input.limit);
  }

  /** A module's refusal as an error response; anything else is a bug and goes on to `onError`. */
  function refuse(c: Context, error: unknown) {
    const refusal = refusalOf(error);
    if (refusal === null) {
      throw error;
    }
    return c.json(errorBody(refusal.name, refusal.status, refusal.data, true), refusal.status);
  }

  const app = new Hono();

  const scannerKey = createScannerKey(db, now);
  /** Whether this is a scan sent with the household's key (D17), which needs no session and may do nothing else. */
  const sentWithKey = async (request: Request): Promise<boolean> => {
    const url = new URL(request.url);
    const key = url.searchParams.get("key");
    return request.method === "POST" && url.pathname === `${SCANNER_PATH}/scans` && key !== null && (await scannerKey.matches(key));
  };
  /** A scan with the key is recorded without a person. */
  const scanContextOf = async (request: Request): Promise<RequestContext> => {
    if (!(await sentWithKey(request))) {
      return contextOf(request);
    }
    const facts = await identity.jobFacts();
    if (facts === null) {
      throw new Error("the household has no organiser");
    }
    return { person: null, user: null, role: "member", time_zone: facts.time_zone, locale: facts.locale, permissions: ["catalog:read", "stock:read", "stock:write"] };
  };
  app.use("*", async (c, next) => {
    if (!fromHere(c.req.raw, publicUrl)) {
      return c.json(errorBody("FORBIDDEN", 403, undefined, false), 403);
    }
    if (OPEN_AUTH_ROUTES.has(`${c.req.method} ${c.req.path}`)) {
      return next();
    }
    if (await sentWithKey(c.req.raw)) {
      return next();
    }
    await contextOf(c.req.raw);
    await next();
    const cookie = await renewal(c.req.raw);
    // Signing in or out has set its own.
    if (cookie !== null && !c.res.headers.has("set-cookie")) {
      c.res.headers.append("set-cookie", cookie);
    }
    return undefined;
  });
  app.route(AUTH_PATH, authRoutes(identity, { secure: publicUrl.startsWith("https:"), refuse }));

  async function serve(c: Context, handler: typeof identityHandler | typeof catalogHandler | typeof stockHandler | typeof recipesHandler | typeof nutritionHandler | typeof plannerHandler | typeof shoppingHandler | typeof aiHandler, prefix: "/identity" | "/catalog" | "/stock" | "/recipes" | "/nutrition" | "/planner" | "/shopping" | "/ai") {
    const request = await contextOf(c.req.raw);
    const { matched, response } = await handler.handle(c.req.raw, { prefix, context: { request } });
    return matched ? response : c.json(errorBody("NOT_FOUND", 404, undefined, false), 404);
  }

  app.all("/identity/*", (c) => serve(c, identityHandler, "/identity"));
  // ERD section 12: stock reacts to a catalog change before the save is answered. A failure doesn't undo the save: the events stay
  // and are handled after the next change or by the host's retry.
  app.all("/catalog/*", async (c) => {
    const response = await serve(c, catalogHandler, "/catalog");
    if (c.req.method !== "GET" && response.ok) {
      await stock.followCatalog(await contextOf(c.req.raw)).catch(console.error);
    }
    return response;
  });
  app.all("/stock/*", (c) => serve(c, stockHandler, "/stock"));
  app.all("/recipes/*", (c) => serve(c, recipesHandler, "/recipes"));
  app.all("/nutrition/*", (c) => serve(c, nutritionHandler, "/nutrition"));
  app.all("/planner/*", (c) => serve(c, plannerHandler, "/planner"));
  app.all("/shopping/*", (c) => serve(c, shoppingHandler, "/shopping"));
  app.all("/ai/*", (c) => serve(c, aiHandler, "/ai"));

  // D3: a suggestion for a barcode, in the asking person's language. It writes nothing: the screen shows it and the household confirms.
  // Any person of the household may ask, and the lookup passes on only the barcode (no name, no address of the household).
  app.get(`${BARCODE_LOOKUP_PATH}/:barcode`, async (c) => {
    const request = await contextOf(c.req.raw);
    const language = new Intl.Locale(request.locale).language;
    return c.json(await lookup.lookupBarcode(c.req.param("barcode"), language));
  });

  // B4: foods whose name holds what was typed, for the person to pick from. It writes nothing, and the search stays on this computer.
  app.get(FOOD_LOOKUP_PATH, async (c) => {
    await contextOf(c.req.raw);
    return c.json(await foodLookup.searchFoods(c.req.query("q") ?? ""));
  });

  // D17: barcodes from a scanner app on a phone, and the mode they are handled in.
  app.route(SCANNER_PATH, scannerRoutes(createScanner({ catalog, stock }), { contextOf, scanContextOf, key: scannerKey }));

  app.get("/modules", (c) => c.json(listModules(db)));

  app.get("/events", async (c) => {
    const query = EventsQuery.safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
    if (!query.success) {
      const invalid = invalidInputOf(query.error);
      return c.json(errorBody("BAD_REQUEST", 400, { code: "invalid_input", field: invalid?.field ?? "", reason: invalid?.reason ?? "invalid" }, true), 400);
    }
    const request = await contextOf(c.req.raw);
    try {
      return c.json(await readEvents(request, { after: query.data.after ?? null, limit: query.data.limit }));
    } catch (error) {
      return refuse(c, error);
    }
  });

  // J8: the stream every open screen follows. A browser sends the ID of the last event it saw as `Last-Event-ID` when it
  // reconnects, and gets everything after it. Without one, or with one too old to continue from, the stream starts now and
  // says so, and the screen fetches everything it shows again.
  app.get(LIVE_PATH, async (c) => {
    const request = await contextOf(c.req.raw);
    // A browser that reconnects by itself sends the header; one that had to make a new connection (the old one failed for good) sends the query.
    const sent = EventId.safeParse(c.req.header("last-event-id") ?? c.req.query("last_event_id"));
    const resumable = sent.success && !cursorIsTooOld(sent.data, now());
    const start = sent.success && resumable ? sent.data : cursorAt(now());
    try {
      // Read once before the stream starts, so a refusal (no permission to read) is an ordinary error response.
      await readEvents(request, { after: start, limit: 1 });
    } catch (error) {
      return refuse(c, error);
    }
    const response = streamSSE(c, (stream) => followEvents(stream, { request, recheck: () =>
        recheck(c.req.raw).catch((error: unknown) => {
          // Logged here, as the app's own errors are: from inside the stream it would be printed with its values.
          console.error(error instanceof Error ? loggable(error) : "the session could not be checked");
          return null;
        }), read: readEvents, start, ready: { resumed: resumable }, timing: liveTiming, now }));
    // `no-transform` keeps a proxy (the web app's rewrite compresses by default) from holding the stream back to compress it.
    response.headers.set("cache-control", "no-cache, no-transform");
    return response;
  });

  app.notFound((c) => c.json(errorBody("NOT_FOUND", 404, undefined, false), 404));
  app.onError((error, c) => {
    if (error instanceof Unauthenticated) {
      return c.json(errorBody("UNAUTHORIZED", 401, undefined, false), 401);
    }
    console.error(loggable(error));
    return c.json(errorBody("INTERNAL_SERVER_ERROR", 500, undefined, false), 500);
  });
  return app;
}
