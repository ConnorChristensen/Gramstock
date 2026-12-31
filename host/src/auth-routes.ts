// Signing in, signing out, using a link and changing a password (A1, A2), under `/auth`. They are the host's because
// they set the session cookie; the rules behind them are identity's. Only `application/json` is read: a page of
// another website can't send that without the host's leave. Nothing sent here is ever logged.
import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { IdentityFailure } from "@gramstock/identity-contract/errors";
import type { IdentityModule } from "@gramstock/identity/identity";
import { sessionCookie, tokenOf, Unauthenticated } from "./sessions.ts";

/** The requests that need no session: everything else does. */
export const OPEN_AUTH_ROUTES: ReadonlySet<string> = new Set(["POST /auth/sign-in", "POST /auth/links/read", "POST /auth/links/accept"]);

export function authRoutes(identity: IdentityModule, options: { readonly secure: boolean; readonly refuse: (c: Context, error: unknown) => Response }): Hono {
  const { secure, refuse } = options;
  const app = new Hono();
  app.use("*", bodyLimit({ maxSize: 16 * 1024 }));
  app.onError((error, c) => {
    if (error instanceof IdentityFailure) {
      return refuse(c, error);
    }
    if (error instanceof Unauthenticated) {
      throw error;
    }
    // The error itself may hold what was sent or a hash, so only its kind is logged.
    console.error(`auth: ${c.req.method} ${c.req.path} failed: ${error.name}`);
    return c.json({ defined: false, code: "INTERNAL_SERVER_ERROR", status: 500, message: "Internal server error" }, 500);
  });

  async function jsonOf(c: Context): Promise<unknown> {
    if (c.req.header("content-type")?.startsWith("application/json") !== true) {
      return null;
    }
    try {
      return await c.req.json();
    } catch {
      return null;
    }
  }

  /** Keeps the new session in this browser and ends the one it had. */
  async function signedIn(c: Context, token: string): Promise<Response> {
    const before = tokenOf(c.req.raw);
    if (before !== null) {
      await identity.signOut(before);
    }
    c.header("set-cookie", sessionCookie(token, secure));
    return c.json({});
  }

  function requireToken(c: Context): string {
    const token = tokenOf(c.req.raw);
    if (token === null) {
      throw new Unauthenticated();
    }
    return token;
  }

  app.post("/sign-in", async (c) => signedIn(c, (await identity.signIn(await jsonOf(c))).token));
  app.post("/links/read", async (c) => c.json(await identity.readLink(await jsonOf(c))));
  app.post("/links/accept", async (c) => signedIn(c, (await identity.acceptLink(await jsonOf(c))).token));
  app.post("/sign-out", async (c) => {
    await identity.signOut(requireToken(c));
    c.header("set-cookie", sessionCookie(null, secure));
    return c.json({});
  });
  app.post("/password", async (c) => {
    await identity.changePassword(requireToken(c), await jsonOf(c));
    return c.json({});
  });
  return app;
}
