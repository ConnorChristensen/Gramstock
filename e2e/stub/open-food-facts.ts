// A stand-in for Open Food Facts for the end-to-end run, so no test reaches the real service. It knows one product, whatever the
// household's language: barcodes starting with 99999 are "Test Cola", with label values; every other barcode is unknown, as on the real service (404 and
// `product_not_found`). Like the real API it returns only the fields asked for. It refuses a request whose User-Agent is not the app's
// name and version alone, so the run also checks that nothing personal goes out.
const PORT = Number(process.env["STUB_PORT"] ?? 3102);

const product: Record<string, unknown> = {
  code: "",
  product_name: "Test Cola",
  product_name_en: "Test Cola",
  lang: "en",
  brands: "Testco, Other",
  product_quantity: 330,
  product_quantity_unit: "ml",
  categories_tags: ["en:beverages", "en:colas"],
  // Sold in the US and France, so whether carbohydrate includes fibre is unclear (L11). No protein, so there is a data gap (B11).
  countries_tags: ["en:united-states", "en:france"],
  nutrition: {
    input_sets: [
      {
        source: "packaging",
        preparation: "as_sold",
        per: "100ml",
        per_quantity: 100,
        per_unit: "ml",
        nutrients: {
          "energy-kcal": { value: 42, unit: "kcal" },
          carbohydrates: { value: 10.6, unit: "g" },
          sugars: { value: 10.6, unit: "g" },
          fat: { value: 0, unit: "g" },
          "saturated-fat": { value: 0, unit: "g" },
          fiber: { value: 1, unit: "g" },
          salt: { value: 0, unit: "g" },
        },
      },
    ],
  },
};

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/ready") {
      return new Response("ready");
    }
    const match = /^\/api\/v3\.6\/product\/(\d+)$/u.exec(url.pathname);
    if (match === null) {
      return new Response("not found", { status: 404 });
    }
    if (!/^Gramstock\/\d+\.\d+\.\d+$/u.test(request.headers.get("user-agent") ?? "")) {
      return new Response("bad user agent", { status: 400 });
    }
    const code = match[1] ?? "";
    if (!code.startsWith("99999")) {
      return Response.json({ code, errors: [], result: { id: "product_not_found" }, status: "failure", warnings: [] }, { status: 404 });
    }
    const asked = (url.searchParams.get("fields") ?? "").split(",");
    const answer = Object.fromEntries(Object.entries({ ...product, code }).filter(([field]) => asked.includes(field)));
    return Response.json({ code, errors: [], product: answer, result: { id: "product_found" }, status: "success", warnings: [] });
  },
});
