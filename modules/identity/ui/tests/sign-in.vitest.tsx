// Signing in, using a link and the links of the Members card, in a DOM, against stand-ins for the API.
import { ORPCError, createORPCClient, type ClientContext, type ClientLink } from "@orpc/client";
import type { ContractRouterClient } from "@orpc/contract";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import type { LinkView } from "@gramstock/identity-contract/auth";
import { identityContract } from "@gramstock/identity-contract/routes";
import { IdentityApiProvider, type IdentityApi } from "../src/api.tsx";
import type { AuthApi } from "../src/auth-api.ts";
import { JoinForm } from "../src/join-form.tsx";
import { MembersCard } from "../src/members-card.tsx";
import { PasswordCard } from "../src/password-card.tsx";
import { SignInForm } from "../src/sign-in-form.tsx";

afterEach(cleanup);

const uuid = (number: number) => `01900000-0000-7000-8000-${String(number).padStart(12, "0")}`;
const VERSION = "2026-12-21T09:00:00.000Z";
const person = (id: string, name: string, role: "owner" | "member", user_id: string | null) => ({ id, user_id, display_name: name, colour: "blue", role, archived_at: null, created_at: VERSION, updated_at: VERSION });
const PEOPLE = [person(uuid(1), "Test Alex", "owner", uuid(11)), person(uuid(2), "Test Child", "member", null)];

const refused = (code: string) => Promise.reject(new ORPCError("REFUSED", { status: 422, data: { code } }));

function fake(auth: Partial<AuthApi> = {}) {
  const calls: { name: string; input: unknown }[] = [];
  let invites: unknown[] = [];
  const link: ClientLink<ClientContext> = {
    call: (path, input) => {
      const name = path.join(".");
      if (name === "getMe") {
        return Promise.resolve(PEOPLE[0]);
      }
      if (name === "listPeople") {
        return Promise.resolve(PEOPLE);
      }
      if (name === "listInvites") {
        return Promise.resolve(invites);
      }
      calls.push({ name, input });
      if (name === "createInvite" && typeof input === "object" && input !== null) {
        const invite = { invited_by: uuid(1), expires_at: VERSION, created_at: VERSION, ...input };
        invites = [invite];
        return Promise.resolve({ invite, token: "test-token" });
      }
      invites = [];
      return Promise.resolve(null);
    },
  };
  const record = (name: string) => (input?: unknown) => {
    calls.push({ name, input });
    return Promise.resolve();
  };
  const view: LinkView = { purpose: "join", household_name: "Test House", invited_by_name: "Test Alex", name: null };
  const api: IdentityApi = {
    identity: createTanstackQueryUtils(createORPCClient<ContractRouterClient<typeof identityContract>>(link)),
    auth: { signIn: record("signIn"), signOut: record("signOut"), acceptLink: record("acceptLink"), changePassword: record("changePassword"), readLink: () => Promise.resolve(view), ...auth },
  };
  return { api, calls };
}

function show(api: IdentityApi, screenUnderTest: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <IdentityApiProvider api={api}>{screenUnderTest}</IdentityApiProvider>
    </QueryClientProvider>,
  );
}

test("signing in says what is missing, then sends the username and password", async () => {
  const user = userEvent.setup();
  const { api, calls } = fake();
  let done = 0;
  show(api, <SignInForm locale="en" done={() => { done += 1; }} />);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(screen.getByText("Type a username.")).toBeDefined();
  expect(calls).toEqual([]);
  await user.type(screen.getByRole("textbox", { name: "Username" }), "Test Alex");
  await user.type(screen.getByLabelText(/^Password/u), "test password");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  await waitFor(() => { expect(done).toBe(1); });
  expect(calls).toEqual([{ name: "signIn", input: { username: "Test Alex", password: "test password" } }]);
});

test("a wrong username or password is said without telling which", async () => {
  const user = userEvent.setup();
  const { api } = fake({ signIn: () => refused("wrong_credentials") });
  show(api, <SignInForm locale="en" done={() => { throw new Error("signed in"); }} />);
  await user.type(screen.getByRole("textbox", { name: "Username" }), "Test Alex");
  await user.type(screen.getByLabelText(/^Password/u), "not it");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByText("That username and password don’t match.")).toBeDefined();
  expect(screen.getByText("Check both and try again.")).toBeDefined();
});

test("joining takes a username and a password of at least 8 characters", async () => {
  const user = userEvent.setup();
  const { api, calls } = fake();
  show(api, <JoinForm locale="en" token="test-token" done={() => undefined} />);
  await user.type(await screen.findByRole("textbox", { name: "Username" }), "Test Sam");
  await user.type(screen.getByLabelText(/^Password/u), "short");
  await user.click(screen.getByRole("button", { name: "Join Test House" }));
  expect(screen.getByText("Use at least 8 characters.")).toBeDefined();
  expect(calls).toEqual([]);
  await user.type(screen.getByLabelText(/^Password/u), " enough");
  await user.click(screen.getByRole("button", { name: "Join Test House" }));
  await waitFor(() => { expect(calls).toEqual([{ name: "acceptLink", input: { token: "test-token", username: "Test Sam", password: "short enough" } }]); });
});

test("a new-password link asks only for the password", async () => {
  const user = userEvent.setup();
  const { api, calls } = fake({ readLink: () => Promise.resolve({ purpose: "new_password", household_name: "Test House", invited_by_name: null, name: "Test Sam" }) });
  show(api, <JoinForm locale="en" token="test-token" done={() => undefined} />);
  expect(await screen.findByText(/For Test Sam in Test House\./u)).toBeDefined();
  expect(screen.queryByRole("textbox", { name: "Username" })).toBeNull();
  await user.type(screen.getByLabelText(/^Password/u), "test password");
  await user.click(screen.getByRole("button", { name: "Save password" }));
  await waitFor(() => { expect(calls).toEqual([{ name: "acceptLink", input: { token: "test-token", password: "test password" } }]); });
});

test("a link that no longer works says so", async () => {
  const { api } = fake({ readLink: () => refused("link_invalid") });
  show(api, <JoinForm locale="en" token="used" done={() => undefined} />);
  expect(await screen.findByRole("heading", { name: "This link no longer works" })).toBeDefined();
});

test("changing the password sends the current and the new one, and empties the boxes", async () => {
  const user = userEvent.setup();
  const { api, calls } = fake();
  show(api, <PasswordCard locale="en" />);
  await user.type(screen.getByLabelText("Current password"), "old password");
  await user.type(screen.getByLabelText("New password"), "new password");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved")).toBeDefined();
  expect(calls).toEqual([{ name: "changePassword", input: { current_password: "old password", new_password: "new password" } }]);
  expect(screen.getByLabelText("Current password")).toHaveProperty("value", "");
});

test("an organiser makes a link, sees its address, and withdraws it", async () => {
  const user = userEvent.setup();
  const { api, calls } = fake();
  show(api, <MembersCard locale="en" />);
  await user.click(await screen.findByRole("button", { name: "Invite someone" }));
  const address = await screen.findByRole("textbox", { name: "Invite link, not used yet" });
  expect(address).toHaveProperty("value", `${window.location.origin}/join/test-token`);
  expect(calls[0]).toMatchObject({ name: "createInvite", input: { purpose: "join", for_person_id: null } });
  await user.click(screen.getByRole("button", { name: "Actions for: Invite link, not used yet" }));
  await user.click(screen.getByRole("menuitem", { name: "Withdraw" }));
  await waitFor(() => { expect(screen.queryByText("Invite link, not used yet")).toBeNull(); });
});

test("someone without a login is invited from their menu", async () => {
  const user = userEvent.setup();
  const { api, calls } = fake();
  show(api, <MembersCard locale="en" />);
  await user.click(await screen.findByRole("button", { name: "Actions for Test Child" }));
  await user.click(screen.getByRole("menuitem", { name: "Invite to sign in" }));
  expect(await screen.findByText("Invite link for Test Child, not used yet")).toBeDefined();
  expect(calls[0]).toMatchObject({ input: { purpose: "join", for_person_id: uuid(2) } });
});
