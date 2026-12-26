// The "Product names" card against a stand-in for the catalog API: what it shows and what Save sends.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { catalogContract } from "@gramstock/catalog-contract/routes";
import { CatalogApiProvider, type CatalogApi } from "../src/api.tsx";
import { ProductNamesSettings } from "../src/product-names-settings.tsx";

afterEach(cleanup);

function show() {
  const sent: unknown[] = [];
  let settings: { product_name_format: string; updated_at: string | null } = { product_name_format: "{name} - {amount} - ({brand})", updated_at: null };
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      switch (path.join(".")) {
        case "personSettings":
          return Promise.resolve(settings);
        case "updatePersonSettings":
          sent.push(input);
          settings = { product_name_format: typeof input === "object" && input !== null && "product_name_format" in input ? String(input.product_name_format) : "", updated_at: "2026-12-21T10:00:00.000Z" };
          return Promise.resolve(settings);
        default:
          return Promise.reject(new Error(`unexpected call ${path.join(".")}`));
      }
    },
  };
  const api: CatalogApi = { catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)), stock: null, nutrition: null };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CatalogApiProvider api={api}>
        <ProductNamesSettings locale="en" />
      </CatalogApiProvider>
    </QueryClientProvider>,
  );
  return { sent };
}

test("B19: shows an example of the pattern as it is typed, and saves it", async () => {
  const user = userEvent.setup();
  const { sent } = show();
  const box = await screen.findByRole("textbox", { name: /Show products as/ });
  expect(screen.getByText("Dark chocolate 70% - 100 g - (Cacao Lane)")).toBeTruthy();
  await user.clear(box);
  await user.type(box, "{{brand} {{name}");
  expect(screen.getByText("Cacao Lane Dark chocolate 70%")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved")).toBeTruthy();
  expect(sent).toEqual([{ expected_updated_at: null, product_name_format: "{brand} {name}" }]);
});

test("B19: a pattern without {name} says why and can't be saved", async () => {
  const user = userEvent.setup();
  const { sent } = show();
  const box = await screen.findByRole("textbox", { name: /Show products as/ });
  await user.clear(box);
  await user.type(box, "{{brand}");
  expect(screen.getByRole("alert").textContent).toBe("Include {name}, so that products can be told apart.");
  expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
  expect(sent).toEqual([]);
});
