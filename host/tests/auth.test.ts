// Signing in over HTTP (A1, A2), on the host as it runs for a household: no development mode, real password hashing.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { LocalDate } from "@gramstock/shared/dates";
import { FoodId, InviteId, newId, PackageId, PersonId, PlanEntryId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-auth-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const PASSWORD = "test password";
const PUBLIC = "http://192.168.1.20:3001";

const configFor = (settings: Record<string, string> = {}) =>
  loadConfig({ DATABASE_URL: `file:${join(folder, "host.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London", GRAMSTOCK_PUBLIC_URL: PUBLIC, ...settings });

type Host = Awaited<ReturnType<typeof createHost>>;

interface Sent {
  readonly cookie?: string;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
}

async function call(host: Host, method: string, path: string, { cookie, body, headers }: Sent = {}) {
  const response = await host.app.request(path, {
    method,
    headers: { ...(cookie === undefined ? {} : { cookie }), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const setCookie = response.headers.get("set-cookie");
  const text = response.headers.get("content-type")?.startsWith("application/json") === true ? await response.text() : "";
  const json: unknown = text === "" ? null : JSON.parse(text);
  return { status: response.status, json, text, setCookie, cookie: setCookie?.split(";")[0] ?? "" };
}

/** Uses a link and returns the cookie of the new session. */
async function accept(host: Host, token: string, username: string | undefined, password = PASSWORD): Promise<string> {
  const accepted = await call(host, "POST", "/auth/links/accept", { body: { token, username, password } });
  expect(accepted.status).toBe(200);
  return accepted.cookie;
}

async function organiser(host: Host, name = "Test Alex"): Promise<string> {
  return accept(host, (await host.identity.serverLink(null)).token, name);
}

const NewInvite = z.object({ token: z.string(), invite: z.object({ id: z.string() }) });

async function invite(host: Host, cookie: string, for_person_id: PersonId | null = null, purpose = "join") {
  const made = await call(host, "POST", "/identity/invites", { cookie, body: { id: newId(InviteId), purpose, for_person_id } });
  expect(made.status).toBe(200);
  return NewInvite.parse(made.json);
}

const Me = z.object({ id: PersonId, display_name: z.string(), role: z.string() });
const me = async (host: Host, cookie: string) => Me.parse((await call(host, "GET", "/identity/me", { cookie })).json);

/** Every route the host has registered, each parameter and wildcard filled in. */
function routesOf(host: Host): string[] {
  const methods = (method: string) => (method === "ALL" ? ["GET", "POST", "PUT", "DELETE"] : [method]);
  return [...new Set(host.app.routes.flatMap((route) => methods(route.method).map((method) => `${method} ${route.path.replaceAll(/:[^/]+|\*/gu, "x")}`)))];
}

test("without a session no route answers but signing in and the two link routes", async () => {
  const host = await createHost(configFor());
  const open = [];
  const routes = routesOf(host);
  for (const prefix of ["identity", "catalog", "stock", "recipes", "nutrition", "planner", "shopping", "ai", "scanner", "events", "live", "modules", "barcode", "food", "auth"]) {
    expect(routes.some((route) => route.includes(`/${prefix}`))).toBe(true);
  }
  for (const route of [...routes, "GET /nothing", "GET /identity/household", "GET /identity/invites"]) {
    const [method = "", path = ""] = route.split(" ");
    const answer = await call(host, method, path, method === "GET" ? {} : { body: {} });
    if (answer.status !== 401) {
      open.push(route);
    }
    const forged = await call(host, method, path, { cookie: "gramstock_session=forged", ...(method === "GET" ? {} : { body: {} }) });
    expect([route, forged.status === 401]).toEqual([route, answer.status === 401]);
  }
  expect(open.sort()).toEqual(["POST /auth/links/accept", "POST /auth/links/read", "POST /auth/sign-in"]);
});

test("the first account keeps the person, and the cookie can't be read by scripts or sent from elsewhere", async () => {
  const host = await createHost(configFor());
  const link = await host.identity.serverLink(null);
  expect((await call(host, "POST", "/auth/links/read", { body: { token: link.token } })).json).toEqual({ purpose: "join", household_name: "Household", invited_by_name: null, name: "Organiser" });
  const accepted = await call(host, "POST", "/auth/links/accept", { body: { token: link.token, username: "Test Alex", password: PASSWORD } });
  expect(accepted.json).toEqual({});
  expect(accepted.setCookie).toMatch(/^gramstock_session=[0-9a-f]{64}; Max-Age=34560000; Path=\/; HttpOnly; SameSite=Lax$/u);
  expect(await me(host, accepted.cookie)).toEqual({ id: DEV_PERSON, display_name: "Test Alex", role: "owner" });
  expect((await call(host, "POST", "/auth/links/accept", { body: { token: link.token, username: "Test Other", password: PASSWORD } })).json).toMatchObject({ status: 404, data: { code: "link_invalid" } });
});

test("over HTTPS the cookie is sent over HTTPS only", async () => {
  const host = await createHost(configFor({ GRAMSTOCK_PUBLIC_URL: "https://gramstock.test" }));
  const link = await host.identity.serverLink(null);
  const accepted = await call(host, "POST", "/auth/links/accept", { body: { token: link.token, username: "Test Alex", password: PASSWORD } });
  expect(accepted.setCookie).toEndWith("; HttpOnly; Secure; SameSite=Lax");
});

test("signing in, a wrong password, and signing out", async () => {
  const host = await createHost(configFor());
  await organiser(host);
  const signIn = (username: string, password: string, cookie?: string) => call(host, "POST", "/auth/sign-in", { body: { username, password }, ...(cookie === undefined ? {} : { cookie }) });
  const wrong = await signIn("Test Alex", "not the password");
  const unknown = await signIn("Test Nobody", "not the password");
  expect(wrong).toMatchObject({ status: 422, setCookie: null, json: { data: { code: "wrong_credentials" } } });
  expect(unknown.text).toBe(wrong.text);
  expect((await call(host, "POST", "/auth/sign-in")).status).toBe(400);

  const first = await signIn("test alex", PASSWORD);
  expect(first.status).toBe(200);
  // Signing in again on the same device ends the session it had.
  const second = await signIn("test alex", PASSWORD, first.cookie);
  expect((await call(host, "GET", "/identity/me", { cookie: first.cookie })).status).toBe(401);
  const out = await call(host, "POST", "/auth/sign-out", { cookie: second.cookie });
  expect(out.setCookie).toContain("Max-Age=0");
  expect((await call(host, "GET", "/identity/me", { cookie: second.cookie })).status).toBe(401);
});

test("an invited member signs in with a new password, can't invite or remove, and is out at once when removed", async () => {
  const host = await createHost(configFor());
  const alex = await organiser(host);
  const sam = await accept(host, (await invite(host, alex)).token, "Test Sam");
  const { id, role } = await me(host, sam);
  expect(role).toBe("member");
  const ownerOnly = { status: 403, json: { data: { code: "owner_only" } } };
  expect(await call(host, "GET", "/identity/invites", { cookie: sam })).toMatchObject(ownerOnly);
  expect(await call(host, "POST", "/identity/invites", { cookie: sam, body: { id: newId(InviteId), purpose: "join" } })).toMatchObject(ownerOnly);
  expect(await call(host, "POST", `/identity/people/${DEV_PERSON}/archive`, { cookie: sam })).toMatchObject(ownerOnly);

  const other = (await call(host, "POST", "/auth/sign-in", { body: { username: "Test Sam", password: PASSWORD } })).cookie;
  expect((await call(host, "POST", "/auth/password", { cookie: sam, body: { current_password: PASSWORD, new_password: "another password" } })).status).toBe(200);
  expect((await call(host, "GET", "/identity/me", { cookie: other })).status).toBe(401);
  expect((await call(host, "GET", "/identity/me", { cookie: sam })).status).toBe(200);

  const stream = await host.app.request("/live", { headers: { cookie: sam } });
  expect(stream.status).toBe(200);
  expect((await call(host, "POST", `/identity/people/${id}/archive`, { cookie: alex })).status).toBe(200);
  expect((await call(host, "GET", "/identity/me", { cookie: sam })).status).toBe(401);
  // The open stream ends by itself within a few seconds.
  expect(await stream.text()).toContain("event: ready");
}, 15_000);

test("a change sent from another website is refused", async () => {
  const host = await createHost(configFor());
  const cookie = await organiser(host);
  const send = (headers: Record<string, string>) => call(host, "POST", "/identity/people", { cookie, headers, body: { id: newId(PersonId), display_name: `Test ${newId(PersonId).slice(-8)}` } });
  expect((await send({})).status).toBe(200);
  expect((await send({ origin: PUBLIC })).status).toBe(200);
  // Opened by another name: the web app says which address the browser used.
  expect((await send({ origin: "http://localhost:3001", "x-forwarded-host": "localhost:3001" })).status).toBe(200);
  expect((await send({ origin: "http://evil.test", "x-forwarded-host": "192.168.1.20:3001" })).status).toBe(403);
  expect((await send({ origin: "null" })).status).toBe(403);
  expect((await call(host, "POST", "/auth/sign-in", { headers: { origin: "http://evil.test" }, body: {} })).status).toBe(403);
});

test("each person sees their own figures only with nutrition on (A4)", async () => {
  const host = await createHost(configFor());
  const alex = await organiser(host);
  const sam = await accept(host, (await invite(host, alex)).token, "Test Sam");
  const on = await call(host, "PUT", "/nutrition/settings", { cookie: alex, body: { tracking: true, expected_updated_at: null } });
  expect(on.status).toBe(200);
  const settings = async (cookie: string) => (await call(host, "GET", "/nutrition/settings", { cookie })).json;
  expect(await settings(alex)).toMatchObject({ tracking: true });
  expect(await settings(sam)).toMatchObject({ tracking: false });
  expect((await call(host, "GET", "/planner/week/nutrition", { cookie: sam })).json).toMatchObject({ status: 403, data: { code: "nutrition_off" } });
});

test("a database from before accounts keeps its people, plan, targets and stock", async () => {
  // As it was made: in development mode, with no tables for accounts.
  const before = await createHost(configFor({ GRAMSTOCK_DEV_MODE: "1", GRAMSTOCK_DEV_PERSON_NAME: "Test Connor" }));
  const child = newId(PersonId);
  const milk = newId(FoodId);
  const meal = newId(PlanEntryId);
  const send = async (method: string, path: string, body?: unknown) => {
    const answer = await call(before, method, path, { body });
    expect([path, answer.status]).toEqual([path, 200]);
    return answer.json;
  };
  await send("POST", "/identity/people", { id: child, display_name: "Test Child" });
  await send("POST", "/catalog/foods", { kind: "product", id: milk, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
  await send("PUT", `/stock/foods/${milk}/shelf-life`, { expected_updated_at: null, pick: { kind: "ask", date_type: "best_before" } });
  await send("POST", "/stock/packages", { ids: [newId(PackageId)], product_id: milk, date: "2027-03-15" });
  await send("PUT", "/nutrition/settings", { tracking: true, expected_updated_at: null });
  const { slots } = z.object({ slots: z.array(z.object({ id: z.string() })) }).parse(await send("GET", "/planner/slots"));
  const date = LocalDate.parse("2027-02-01");
  await send("POST", "/planner/entries", { id: meal, date, slot_id: slots[0]?.id, what: { kind: "food", food_id: milk }, portions: [{ person_id: DEV_PERSON, grams: 200, origin: "manual" }] });
  const kept = [`/stock/packages?product_id=${milk}`, "/nutrition/targets", `/planner/week?date=${date}`, "/identity/people"];
  const readAll = async (host: Host, cookie?: string) => Promise.all(kept.map(async (path) => (await call(host, "GET", path, cookie === undefined ? {} : { cookie })).json));
  const data = await readAll(before);
  before.db.$client.close();
  const old = new Database(join(folder, "host.sqlite"));
  for (const table of ["identity_invite", "identity_session", "identity_credential", "identity_user"]) {
    old.run(`DROP TABLE ${table}`);
  }
  old.run("DELETE FROM identity_migrations WHERE name LIKE '%accounts'");
  old.close();

  const host = await createHost(configFor());
  const link = await host.identity.serverLink(null);
  const cookie = await accept(host, link.token, "Test Connor");
  const after = await readAll(host, cookie);
  expect(after.slice(0, 3)).toEqual(data.slice(0, 3));
  expect((await me(host, cookie)).id).toBe(DEV_PERSON);
  expect(after[3]).toHaveLength(2);
});

test("the jobs run with nobody signed in, before any account exists", async () => {
  const host = await createHost(configFor());
  const context = await host.jobContext();
  expect(context).toMatchObject({ person: DEV_PERSON, user: null, role: "owner" });
  await host.workflows.saveDays(context);
  await host.stock.followCatalog(context);
});

test("the scanner's key sends scans without a person and does nothing else, and a new one ends the old (D17)", async () => {
  const host = await createHost(configFor());
  const alex = await organiser(host);
  const sam = await accept(host, (await invite(host, alex)).token, "Test Sam");
  const milk = newId(FoodId);
  expect((await call(host, "POST", "/catalog/foods", { cookie: alex, body: { kind: "product", id: milk, name: "Test Milk 1 L", measure: "ml", package_size: 1000 } })).status).toBe(200);
  expect((await call(host, "PUT", "/catalog/barcodes/4000000000001", { cookie: alex, body: { product_id: milk } })).status).toBe(200);
  const address = async (cookie: string) => (await call(host, "GET", "/scanner/address", { cookie })).json;
  expect(await address(alex)).toEqual({ can_change: true, created_at: null });
  expect(await address(sam)).toEqual({ can_change: false, created_at: null });
  expect(await call(host, "POST", "/scanner/address", { cookie: sam })).toMatchObject({ status: 403, json: { data: { code: "owner_only" } } });
  const make = async () => z.object({ key: z.string() }).parse((await call(host, "POST", "/scanner/address", { cookie: alex })).json).key;
  const key = await make();
  const scan = (withKey: string) => call(host, "POST", `/scanner/scans?key=${withKey}`, { body: { content: "4000000000001" } });

  expect((await call(host, "PUT", "/scanner/mode", { cookie: alex, body: { mode: "out" } })).status).toBe(200);
  // Nothing in stock yet: the key gets the module's answer, so it reached stock.
  expect(await scan(key)).toMatchObject({ status: 200, json: { outcome: { kind: "refused" } } });
  await call(host, "PUT", "/scanner/mode", { cookie: alex, body: { mode: "in" } });
  await call(host, "PUT", `/stock/foods/${milk}/shelf-life`, { cookie: alex, body: { expected_updated_at: null, pick: { kind: "own", values: { date_type: "best_before", sealed: { amount: 7, unit: "day" } } } } });
  expect(await scan(key)).toMatchObject({ status: 200, json: { outcome: { kind: "added" } } });
  const packages = await call(host, "GET", `/stock/packages?product_id=${milk}`, { cookie: alex });
  expect(packages.json).toHaveLength(1);

  const unauthenticated = { status: 401 };
  for (const [method, path] of [["GET", `/scanner?key=${key}`], ["PUT", `/scanner/mode?key=${key}`], ["GET", `/scanner/address?key=${key}`], ["POST", `/scanner/address?key=${key}`], ["GET", `/scanner/scans?key=${key}`], ["POST", `/scanner/scans/?key=${key}`], ["POST", `/stock/packages?key=${key}`], ["GET", `/identity/me?key=${key}`]] as const) {
    expect([path, (await call(host, method, path, method === "GET" ? {} : { body: {} })).status]).toEqual([path, unauthenticated.status]);
  }
  expect((await scan("not the key")).status).toBe(401);
  const second = await make();
  expect((await scan(key)).status).toBe(401);
  expect((await scan(second)).status).toBe(200);
});
