// The settings cards in a DOM, against a small stand-in for the API.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { identityContract } from "@gramstock/identity-contract/routes";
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
      if (path.join(".") === "getMe") {
        return Promise.resolve({ id: "me" });
      }
      if (path.join(".") === "getTargets") {
        return Promise.resolve({ person_id: "me", on: "2026-03-04", targets: [], limits: [], guideline: [{ code: "salt", amount: 5 }], on_target_percent: 10, close_percent: 20, updated_at: settings.updated_at });
      }
      if (path.join(".") === "updateSettings") {
        saved.push(input);
        settings = { ...settings, tracking: true };
      }
      return Promise.resolve(structuredClone(settings));
    },
  };
  const api = {
    nutrition: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof nutritionContract>>(link)),
    identity: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof identityContract>>(link)),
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

test("targets and percentages are checked while typing and saved with one Save (I1)", async () => {
  const user = userEvent.setup();
  const saved: unknown[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      if (path.join(".") === "getMe") {
        return Promise.resolve({ id: "me" });
      }
      if (path.join(".") === "getSettings") {
        return Promise.resolve({ tracking: true, energy_unit: "kcal", energy_unit_is_default: true, updated_at: "v1" });
      }
      if (path.join(".") === "setTargets") {
        saved.push(input);
      }
      return Promise.resolve({ person_id: "me", on: "2026-03-04", targets: [], limits: [], guideline: [{ code: "salt", amount: 5 }], on_target_percent: 10, close_percent: 20, updated_at: "v1" });
    },
  };
  const api = {
    nutrition: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof nutritionContract>>(link)),
    identity: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof identityContract>>(link)),
    catalog: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof catalogContract>>(link)),
  };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NutritionApiProvider api={api}>
        <NutritionCard locale="en" />
      </NutritionApiProvider>
    </QueryClientProvider>,
  );
  await user.type(await screen.findByRole("textbox", { name: "Energy target" }), "2000");
  expect(screen.getByRole("cell", { name: "1,800–2,200 kcal" })).toBeDefined();
  const yellow = screen.getByRole("textbox", { name: "Yellow, close: within *" });
  await user.clear(yellow);
  await user.type(yellow, "10");
  expect(screen.getByText("Yellow has to be wider than green. Enter more than 10.")).toBeDefined();
  expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  await user.clear(yellow);
  await user.type(yellow, "25");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(saved).toEqual([{ targets: [{ code: "energy_kcal", amount: 2000 }], on_target_percent: 10, close_percent: 25, expected_updated_at: "v1" }]); });
  await user.click(screen.getByText("Limits, from the WHO guideline"));
  await user.click(screen.getByRole("button", { name: "Back to 5 g" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(saved[1]).toMatchObject({ limits: [{ code: "salt", amount: 5 }] }); });
});
