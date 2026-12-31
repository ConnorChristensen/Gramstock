import type { NextConfig } from "next";

const dist = process.env["GRAMSTOCK_WEB_DIST"];
const host = process.env["GRAMSTOCK_BACKEND_URL"] ?? "http://127.0.0.1:3000";

const config: NextConfig = {
  // The end-to-end run builds elsewhere, so it can start while a development server of the same app is running.
  distDir: dist ?? ".next",
  // Each such build has its own generated types, so its type check does not see the others'.
  typescript: { tsconfigPath: dist === undefined ? "tsconfig.json" : `tsconfig${dist.replace(".next-", ".")}.json` },
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@gramstock/ui", "@gramstock/ai-ui", "@gramstock/ai-contract", "@gramstock/stock-ui", "@gramstock/catalog-ui", "@gramstock/recipes-ui", "@gramstock/identity-ui", "@gramstock/today-ui", "@gramstock/shopping-ui", "@gramstock/shopping-contract", "@gramstock/planner-ui", "@gramstock/planner-contract", "@gramstock/nutrition-ui", "@gramstock/nutrition-contract", "@gramstock/identity-contract", "@gramstock/recipes-contract", "@gramstock/stock-contract", "@gramstock/catalog-contract", "@gramstock/shared"],
  // A module's list is at its root, which the API client asks for as `/api/recipes/`. Next would answer that with a redirect to the
  // address without the slash, which the client does not follow; the host takes both.
  skipTrailingSlashRedirect: true,
  // The development server's request log would hold a one-time link's token, and the key in the scanner's address.
  logging: { incomingRequests: { ignore: [/\/join\//u, /\/api\/scanner\/scans/u] } },
  // Reading a recipe with AI takes longer than the 30 s the proxy otherwise waits (K7).
  experimental: { proxyTimeout: 150_000 },
  // The browser talks to the host through the web app's own address: one origin, so no CORS.
  rewrites: () => Promise.resolve([{ source: "/api/:path*", destination: `${host}/:path*` }]),
};

export default config;
