// The web app again, on a second host: pages come from the one production build, and `/api/...` goes to another host
// than the build's own rewrite points at. Turning nutrition on changes every screen of the person all other tests
// share, so the nutrition tests have a household of their own. Pages rendered on the server still read the first host;
// the screens they test read in the browser.
import { z } from "zod";

const env = z.object({ PROXY_PORT: z.coerce.number(), WEB_URL: z.url(), API_URL: z.url() }).parse(Bun.env);

Bun.serve({
  hostname: "127.0.0.1",
  port: env.PROXY_PORT,
  // The live stream stays open.
  idleTimeout: 0,
  async fetch(request) {
    const url = new URL(request.url);
    const api = url.pathname.startsWith("/api/");
    const target = new URL(`${api ? url.pathname.slice("/api".length) : url.pathname}${url.search}`, api ? env.API_URL : env.WEB_URL);
    const headers = new Headers(request.headers);
    // `fetch` would unpack a packed answer and pass the header on as if it hadn't.
    headers.set("accept-encoding", "identity");
    try {
      return await fetch(target, { method: request.method, headers, body: request.body, redirect: "manual", signal: request.signal });
    } catch {
      return new Response("not up yet", { status: 502 });
    }
  },
});
