// The settings cards in a DOM, against a small stand-in for the API.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { catalogContract } from "@gramstock/catalog-contract/routes";
import { nutritionContract } from "@gramstock/nutrition-contract/routes";
import { NutritionApiProvider } from "../src/api.tsx";
import { EnergyUnitCard } from "../src/energy-unit-card.tsx";
import { NutritionCard } from "../src/nutrition-card.tsx";

afterEach(cleanup);

test("turning nutrition on saves it and brings the energy unit card", async () => {
  const user = userEvent.setup();
  const saved: unknown[] = [];
  let settings = { tracking: false, energy_unit: "kcal", energy_unit_is_default: true, updated_at: null };
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      if (path.join(".") === "updateSettings") {
        saved.push(input);
        settings = { ...settings, tracking: true };
      }
      return Promise.resolve(structuredClone(settings));
    },
  };
  const api = {
    nutrition: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof nutritionContract>>(link)),
    // These cards name no food.
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NutritionApiProvider api={api}>
        <NutritionCard locale="en" />
        <EnergyUnitCard locale="en" />
      </NutritionApiProvider>
    </QueryClientProvider>,
  );
  const box = await screen.findByRole("switch", { name: "Track my nutrition" });
  expect(screen.queryByText("Energy unit")).toBeNull();
  await user.click(box);
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(screen.getByRole("radio", { name: "kJ" })).toBeDefined(); });
  expect(saved).toEqual([{ tracking: true, expected_updated_at: null }]);
});
