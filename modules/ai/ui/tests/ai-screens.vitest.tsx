// The AI helpers' screen parts in a DOM, against a stand-in for the APIs: the settings card and "What will be sent".
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import { aiContract } from "@gramstock/ai-contract/routes";
import { identityContract } from "@gramstock/identity-contract/routes";
import { AiApiProvider, type AiApi } from "../src/api.tsx";
import { useFoodSuggester } from "../src/food-suggester.tsx";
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
        case "previewSuggestions":
          return Promise.resolve({ lines: ["1 test mystery"], categories: ["Test Herbs"] });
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

test("K6: an organiser turns AI on, and the card says who answers and what is sent", async () => {
  const user = userEvent.setup();
  const host = fakeHost();
  show(host.api, <AiSettingsCard locale="en" />);
  const box = await screen.findByRole<HTMLInputElement>("checkbox", { name: "Use AI helpers" });
  expect(box.checked).toBe(false);
  expect(screen.getByText("Answered by Test Provider, model test-model.")).toBeTruthy();
  expect(screen.getByText(/Never sent: products/u)).toBeTruthy();
  await user.click(box);
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved")).toBeTruthy();
  expect(host.calls.find((call) => call.path === "updateSettings")?.input).toEqual({ enabled: true, expected_updated_at: null });
});

test("K6: someone who isn't an organiser can't change it", async () => {
  show(fakeHost({ role: "member" }).api, <AiSettingsCard locale="en" />);
  expect((await screen.findByRole<HTMLInputElement>("checkbox", { name: "Use AI helpers" })).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

function Beside() {
  const suggester = useFoodSuggester("en");
  return <>{suggester.disclosure(["1 test mystery"])}</>;
}

test("K6: \"What will be sent\" shows the exact lines and category names", async () => {
  const user = userEvent.setup();
  show(fakeHost({ enabled: true }).api, <Beside />);
  await user.click(await screen.findByRole("button", { name: "What will be sent" }));
  expect(await screen.findByText("1 test mystery")).toBeTruthy();
  expect(screen.getByText("Test Herbs")).toBeTruthy();
});

test("K6: with AI off there is nothing beside the button", async () => {
  const host = fakeHost();
  show(host.api, <Beside />);
  await waitFor(() => { expect(host.calls.length).toBeGreaterThan(0); });
  expect(screen.queryByRole("button", { name: "What will be sent" })).toBeNull();
});
