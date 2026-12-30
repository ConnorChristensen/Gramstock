// The AI helpers' screen parts in a DOM, against a stand-in for the APIs: the settings card.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import { aiContract } from "@gramstock/ai-contract/routes";
import { identityContract } from "@gramstock/identity-contract/routes";
import { AiApiProvider, type AiApi } from "../src/api.tsx";
import { AiSettingsCard } from "../src/settings-card.tsx";

afterEach(() => {
  cleanup();
});

function fakeHost(options: { role?: "owner" | "member"; enabled?: boolean } = {}) {
  const calls: { path: string; input: unknown }[] = [];
  let enabled = options.enabled ?? false;
  const settings = () => ({ enabled, provider: { name: "Test Provider", model: "test-model" }, updated_at: null });
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      calls.push({ path: name, input });
      switch (name) {
        case "getMe":
          return Promise.resolve({ role: options.role ?? "owner" });
        case "updateSettings":
          enabled = true;
          return Promise.resolve(settings());
        default:
          return Promise.resolve(settings());
      }
    },
  };
  const api: AiApi = {
    ai: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof aiContract>>(link)),
    identity: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof identityContract>>(link)),
  };
  return { api, calls };
}

function show(api: AiApi, screenOf: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AiApiProvider api={api}>{screenOf}</AiApiProvider>
    </QueryClientProvider>,
  );
}

test("K: an organiser turns AI on, and the card says who answers and what is sent", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, <AiSettingsCard locale="en" />);
  const box = await screen.findByRole<HTMLInputElement>("checkbox", { name: "Use AI helpers" });
  expect(box.checked).toBe(false);
  expect(screen.getByText("Answered by Test Provider, model test-model.")).toBeTruthy();
  expect(screen.getByText(/the text you give, the names of your food categories/u)).toBeTruthy();
  expect(screen.getByText(/^Never sent: products, brands, stock/u)).toBeTruthy();
  await user.click(box);
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved")).toBeTruthy();
  expect(host.calls.find((call) => call.path === "updateSettings")?.input).toEqual({ enabled: true, expected_updated_at: null });
});

test("K: someone who isn't an organiser can't change it", async () => {
  show(fakeHost({ role: "member" }).api, <AiSettingsCard locale="en" />);
  expect((await screen.findByRole<HTMLInputElement>("checkbox", { name: "Use AI helpers" })).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});
