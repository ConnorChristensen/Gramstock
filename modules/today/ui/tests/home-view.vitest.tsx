// Home's own part in a DOM: the household's date, the places a shell fills, and the day turning over.
import { createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { identityContract } from "@gramstock/identity-contract/routes";
import { TodayApiProvider, type TodayApi } from "../src/api.tsx";
import { HomeView } from "../src/home-view.tsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function api(timeZone: string): TodayApi {
  const link: ClientLink<ClientContext> = { call: () => Promise.resolve({ name: "Test Home", time_zone: timeZone }) };
  const identity: ContractRouterClient<typeof identityContract> = createORPCClient(link);
  return { identity: createTanstackQueryUtils(identity) };
}

test("the date is the household's, and turns over at its midnight, reading everything again", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // 23:59:45 on 22 December in Amsterdam.
  vi.setSystemTime(new Date("2026-12-22T22:59:45Z"));
  const client = new QueryClient();
  const invalidated = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <TodayApiProvider api={api("Europe/Amsterdam")}>
        <HomeView locale="en" attention={null} />
      </TodayApiProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Today, Tuesday, December 22")).toBeTruthy();
  expect(invalidated).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  expect(screen.getByText("Today, Wednesday, December 23")).toBeTruthy();
  expect(invalidated).toHaveBeenCalled();
});

test("without a planner there are no meals, and an empty list says nothing needs attention", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TodayApiProvider api={api("Europe/London")}>
        <HomeView locale="en" attention={null} />
      </TodayApiProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByRole("list").childElementCount).toBe(0);
  expect(screen.getByText("Nothing needs attention.")).toBeTruthy();
});
