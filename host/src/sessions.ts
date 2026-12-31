// Who is making a request (ERD section 12): the session cookie turned into a `RequestContext`, with the person's role
// as it is at that moment. In development mode, for tests only, every request is made by one fixed person. Jobs of the
// host's own have no request and act as the organiser longest in the household.
import { parse, serialize } from "hono/utils/cookie";
import type { IdentityModule } from "@gramstock/identity/identity";
import { RequestContext } from "@gramstock/shared/request-context";
import type { Locale } from "@gramstock/shared/request-context";
import { DEV_PERSON, devContext, PERMISSIONS } from "./dev-context.ts";

const COOKIE = "gramstock_session";
/** As long as browsers keep a cookie. The host is what ends a session, 90 days after its last use. */
const COOKIE_SECONDS = 400 * 86_400;

/** The request has no session that counts. */
export class Unauthenticated extends Error {
  constructor() {
    super("unauthenticated");
    this.name = "Unauthenticated";
  }
}

export interface Sessions {
  /** Who is asking; throws `Unauthenticated` without a session. Asked twice of one request, it reads once. */
  readonly contextOf: (request: Request) => Promise<RequestContext>;
  /** The same, read again and not counted as use: null once the session is gone. For a stream that stays open. */
  readonly recheck: (request: Request) => Promise<RequestContext | null>;
  /** The cookie to send again, if this request moved the session's expiry. */
  readonly renewal: (request: Request) => Promise<string | null>;
}

/** The token the browser sent, or null. */
export function tokenOf(request: Request): string | null {
  return parse(request.headers.get("cookie") ?? "", COOKIE)[COOKIE] ?? null;
}

/** The `Set-Cookie` header that keeps a token in the browser; `secure` when the app's address is HTTPS. */
export function sessionCookie(token: string | null, secure: boolean): string {
  return serialize(COOKIE, token ?? "", { httpOnly: true, sameSite: "Lax", secure, path: "/", maxAge: token === null ? 0 : COOKIE_SECONDS });
}

export function createSessions(deps: { readonly identity: IdentityModule; readonly devMode: boolean; readonly devLocale: Locale; readonly secure: boolean }): Sessions {
  const { identity, devMode, devLocale, secure } = deps;

  async function development(): Promise<{ context: RequestContext; renewed: string | null }> {
    const facts = await identity.contextFacts(DEV_PERSON);
    if (facts === null) {
      throw new Error("the development person isn't in the household");
    }
    return { context: devContext(devLocale, facts), renewed: null };
  }

  async function read(request: Request, touch: boolean): Promise<{ context: RequestContext; renewed: string | null }> {
    if (devMode) {
      return development();
    }
    const token = tokenOf(request);
    const session = token === null ? null : await identity.session(token, { touch });
    if (session === null) {
      throw new Unauthenticated();
    }
    const { person, user, role, time_zone, locale } = session;
    // Every person of the household may use every module; what only an organiser does, each module checks by role.
    const context = RequestContext.parse({ person, user, role, time_zone, locale, permissions: PERMISSIONS });
    return { context, renewed: session.renewed && token !== null ? sessionCookie(token, secure) : null };
  }

  const seen = new WeakMap<Request, Promise<{ context: RequestContext; renewed: string | null }>>();
  const once = (request: Request) => {
    const found = seen.get(request) ?? read(request, true);
    seen.set(request, found);
    return found;
  };

  return {
    contextOf: async (request) => (await once(request)).context,
    recheck: async (request) => {
      try {
        return (await read(request, false)).context;
      } catch (error) {
        if (error instanceof Unauthenticated) {
          return null;
        }
        throw error;
      }
    },
    renewal: async (request) => (await once(request)).renewed,
  };
}
