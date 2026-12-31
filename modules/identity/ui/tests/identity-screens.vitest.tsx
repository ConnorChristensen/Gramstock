// The identity cards in a DOM, against a small in-memory stand-in for the API: what they show to whom, and what they
// send.
import { createORPCClient, ORPCError, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import { identityContract } from "@gramstock/identity-contract/routes";
import { IdentityApiProvider, type IdentityApi } from "../src/api.tsx";
import { createAuthApi } from "../src/auth-api.ts";
import { ColourCard } from "../src/colour-card.tsx";
import { HouseholdCard } from "../src/household-card.tsx";
import { MembersCard } from "../src/members-card.tsx";

afterEach(cleanup);

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const ALEX = uuid(1);
const SAM = uuid(2);
const VERSION = "2026-12-21T09:00:00.000Z";

const person = (id: string, name: string, role: "owner" | "member", colour: string) => ({ id, user_id: null, display_name: name, colour, role, archived_at: null, created_at: VERSION, updated_at: VERSION });
const PEOPLE = [person(ALEX, "Test Alex", "owner", "blue"), person(SAM, "Test Sam", "member", "green")];
const HOUSEHOLD = { id: uuid(9), name: "Test House", time_zone: "Europe/London", locale: "en-GB", country: "GB", created_at: VERSION, updated_at: VERSION };

function fakeHost(options: { as?: string; refuse?: string } = {}) {
  const writes: { path: string; input: Record<string, unknown> }[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      const body: Record<string, unknown> = typeof input === "object" && input !== null ? Object.fromEntries(Object.entries(input)) : {};
      switch (name) {
        case "getHousehold":
          return Promise.resolve(HOUSEHOLD);
        case "listInvites":
          return Promise.resolve([]);
        case "listPeople":
          return Promise.resolve(PEOPLE);
        case "getMe":
          return Promise.resolve(PEOPLE.find((row) => row.id === (options.as ?? ALEX)));
        default:
          writes.push({ path: name, input: body });
          if (options.refuse === name) {
            return Promise.reject(new ORPCError("CONFLICT", { defined: true, status: 409, data: { code: "name_in_use", person_id: SAM } }));
          }
          return Promise.resolve(name === "updateHousehold" ? { ...HOUSEHOLD, ...body } : { ...PEOPLE[0], ...body });
      }
    },
  };
  const auth: IdentityApi["auth"] = createAuthApi(() => "http://host.test", () => Promise.reject(new Error("not used")));
  const api: IdentityApi = { auth, identity: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof identityContract>>(link)) };
  return { api, writes };
}

function show(api: IdentityApi, card: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <IdentityApiProvider api={api}>{card}</IdentityApiProvider>
    </QueryClientProvider>,
  );
}

test("an organiser changes the household's name and time zone", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <HouseholdCard locale="en" />);
  const name = await screen.findByRole("textbox", { name: "Name" });
  await user.clear(name);
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByRole("alert").textContent).toBe("Type a name.");
  await user.type(name, "Test Home");
  await user.selectOptions(screen.getByRole("combobox", { name: "Time zone" }), "Asia/Tokyo");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Saved");
  expect(writes).toEqual([{ path: "updateHousehold", input: { name: "Test Home", time_zone: "Asia/Tokyo", expected_updated_at: VERSION } }]);
});

test("a member sees the household and its members but can change neither", async () => {
  const { api } = fakeHost({ as: SAM });
  show(api, <><HouseholdCard locale="en" /><MembersCard locale="en" /></>);
  expect((await screen.findByRole<HTMLInputElement>("textbox", { name: "Name" })).disabled).toBe(true);
  expect(await screen.findByText("Test Sam (you)")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

test("the members are listed with their roles, and someone without a login is added", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <MembersCard locale="en" />);
  expect((await screen.findAllByRole("listitem")).map((item) => item.textContent)).toEqual(["TTest Alex (you)Organiser", "TTest SamMember"]);
  await user.click(screen.getByRole("button", { name: "Add someone without a login" }));
  const dialog = screen.getByRole("dialog");
  await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Test Child");
  await user.click(within(dialog).getByRole("button", { name: "Add" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes.map((write) => [write.path, write.input["display_name"]])).toEqual([["addPerson", "Test Child"]]);
});

test("a refused name is said in the dialog, with what was typed still there", async () => {
  const user = userEvent.setup();
  show(fakeHost({ refuse: "addPerson" }).api, <MembersCard locale="en" />);
  await user.click(await screen.findByRole("button", { name: "Add someone without a login" }));
  await user.type(screen.getByRole("textbox", { name: "Name" }), "test sam");
  await user.click(screen.getByRole("button", { name: "Add" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Someone in the household already has that name.");
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Name" }).value).toBe("test sam");
});

test("renaming keeps the colour, removing asks first, and you can't remove yourself", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost();
  show(api, <MembersCard locale="en" />);
  await user.click(await screen.findByRole("button", { name: "Actions for Test Alex" }));
  expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Rename"]);
  await user.keyboard("{Escape}");

  await user.click(screen.getByRole("button", { name: "Actions for Test Sam" }));
  await user.click(screen.getByRole("menuitem", { name: "Rename" }));
  const name = screen.getByRole("textbox", { name: "Name" });
  await user.clear(name);
  await user.type(name, "Test Samira");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });

  await user.click(screen.getByRole("button", { name: "Actions for Test Sam" }));
  await user.click(screen.getByRole("menuitem", { name: "Remove" }));
  expect(writes.map((write) => write.path)).toEqual(["updatePerson"]);
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(writes).toEqual([
    { path: "updatePerson", input: { id: SAM, display_name: "Test Samira", colour: "green", expected_updated_at: VERSION } },
    { path: "archivePerson", input: { id: SAM } },
  ]);
});

test("your colour is one of six, and saving it keeps your name", async () => {
  const user = userEvent.setup();
  const { api, writes } = fakeHost({ as: SAM });
  show(api, <ColourCard locale="en" />);
  expect((await screen.findAllByRole("radio")).map((radio) => radio.getAttribute("aria-label"))).toEqual(["Blue", "Green", "Yellow", "Orange", "Pink", "Violet"]);
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "Green" }).checked).toBe(true);
  await user.click(screen.getByRole("radio", { name: "Pink" }));
  await user.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Saved");
  expect(writes).toEqual([{ path: "updatePerson", input: { id: SAM, display_name: "Test Sam", colour: "pink", expected_updated_at: VERSION } }]);
});
