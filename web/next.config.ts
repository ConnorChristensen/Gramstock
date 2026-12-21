import type { NextConfig } from "next";

const host = process.env["GRAMSTOCK_HOST_URL"] ?? "http://127.0.0.1:3000";

const config: NextConfig = {
  // The workspace packages ship TypeScript source.
  transpilePackages: ["@gramstock/ui", "@gramstock/stock-ui", "@gramstock/catalog-ui", "@gramstock/stock-contract", "@gramstock/catalog-contract", "@gramstock/shared"],
  // The browser talks to the host through the web app's own address: one origin, so no CORS.
  rewrites: () => Promise.resolve([{ source: "/api/:path*", destination: `${host}/:path*` }]),
};

export default config;
