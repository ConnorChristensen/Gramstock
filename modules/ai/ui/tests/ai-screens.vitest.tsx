// The AI helpers' screen parts in a DOM, against a stand-in for the APIs: the settings card, and importing a recipe.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import { aiContract } from "@gramstock/ai-contract/routes";
import { identityContract } from "@gramstock/identity-contract/routes";
import { AiApiProvider, type AiApi } from "../src/api.tsx";
import { AiImportCard } from "../src/import-card.tsx";
import { AiRecipeImport } from "../src/recipe-import.tsx";
import { AiSettingsCard } from "../src/settings-card.tsx";

afterEach(() => {
  cleanup();
});

function fakeHost(options: { role?: "owner" | "member"; enabled?: boolean; recipe?: () => Promise<unknown> } = {}) {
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
        case "importRecipe":
          return options.recipe?.() ?? new Promise(() => {});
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

function Import(props: { onRead: () => void }) {
  const [text, setText] = useState("");
  return <AiRecipeImport locale="en" text={text} onText={setText} onRead={props.onRead} />;
}

test("K7: “Import with AI” is offered only while AI is on", async () => {
  const on = fakeHost({ enabled: true });
  show(on.api, <AiImportCard locale="en" href="/recipes/new/ai" />);
  expect((await screen.findByRole("link", { name: /Import with AI/u })).getAttribute("href")).toBe("/recipes/new/ai");
  cleanup();
  const off = fakeHost();
  show(off.api, <AiImportCard locale="en" href="/recipes/new/ai" />);
  await waitFor(() => { expect(off.calls).toHaveLength(1); });
  expect(screen.queryByRole("link")).toBeNull();
});

test("K7: a text is filled in, and what was read is handed on", async () => {
  const user = userEvent.setup();
  let read = 0;
  const host = fakeHost({ enabled: true, recipe: () => Promise.resolve({}) });
  show(host.api, <Import onRead={() => { read += 1; }} />);
  const fill = screen.getByRole<HTMLButtonElement>("button", { name: "Fill in the recipe" });
  expect(fill.disabled).toBe(true);
  await user.type(screen.getByRole("textbox", { name: "Text of the recipe" }), "Test text");
  await user.click(fill);
  await waitFor(() => { expect(read).toBe(1); });
  expect(host.calls.find((call) => call.path === "importRecipe")?.input).toEqual({ text: "Test text" });
});

test("K7: it can be stopped while it works, and says when no recipe was found", async () => {
  const user = userEvent.setup();
  let answer: () => Promise<unknown> = () => new Promise(() => {});
  const host = fakeHost({ enabled: true, recipe: () => answer() });
  show(host.api, <Import onRead={() => { expect.unreachable(); }} />);
  await user.type(screen.getByRole("textbox", { name: "Text of the recipe" }), "Test text");
  await user.click(screen.getByRole("button", { name: "Fill in the recipe" }));
  expect(screen.getByText("Filling in the recipe")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Stop" }));
  expect(screen.queryByText("Filling in the recipe")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();

  answer = () => Promise.reject(new ORPCError("REFUSED", { data: { code: "ai_no_recipe" } }));
  await user.click(screen.getByRole("button", { name: "Fill in the recipe" }));
  expect(await screen.findByText("No recipe found")).toBeTruthy();
});
