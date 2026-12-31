// The household over HTTP (A2, A5): made at the first start from the settings, never remade, and what every
// module's "today" and permissions are read from.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { FoodId, newId, PackageId, PersonId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { DEV_PERSON } from "../src/dev-context.ts";
import { createHost } from "../src/main.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-identity-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const configFor = (settings: Record<string, string> = {}) => loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "host.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London", GRAMSTOCK_DEV_LOCALE: "nl", ...settings });

type Host = Awaited<ReturnType<typeof createHost>>;

async function call(host: Host, method: string, path: string, body?: unknown) {
  const response = await host.app.request(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: unknown = await response.json();
  return { status: response.status, json };
}

const Household = z.object({ name: z.string(), time_zone: z.string(), locale: z.string(), country: z.string(), updated_at: z.string() });
const People = z.array(z.object({ id: PersonId, display_name: z.string(), role: z.string() }));

const household = async (host: Host) => Household.parse((await call(host, "GET", "/identity/household")).json);
const people = async (host: Host) => People.parse((await call(host, "GET", "/identity/people")).json);

test("the first start makes the household and its organiser from the settings", async () => {
  const host = await createHost(configFor({ GRAMSTOCK_DEV_HOUSEHOLD_NAME: "Test House", GRAMSTOCK_DEV_PERSON_NAME: "Test Organiser" }));
  expect(await household(host)).toMatchObject({ name: "Test House", time_zone: "Europe/London", locale: "nl", country: "NL" });
  expect(await people(host)).toEqual([{ id: DEV_PERSON, display_name: "Test Organiser", role: "owner" }]);
});

test("without the settings they are called Household and Organiser", async () => {
  const host = await createHost(configFor());
  expect((await household(host)).name).toBe("Household");
  expect((await people(host)).map((person) => person.display_name)).toEqual(["Organiser"]);
});

test("a second start makes nothing twice, and a changed setting doesn't undo what was changed on screen", async () => {
  const first = await createHost(configFor());
  const before = await household(first);
  expect((await call(first, "PUT", "/identity/household", { name: "Test Home", time_zone: "Asia/Tokyo", expected_updated_at: before.updated_at })).status).toBe(200);
  first.db.$client.close();

  const second = await createHost(configFor({ GRAMSTOCK_DEV_HOUSEHOLD_NAME: "Test Other", GRAMSTOCK_DEV_PERSON_NAME: "Test Other", GRAMSTOCK_DEV_TIME_ZONE: "Europe/Paris" }));
  expect(await household(second)).toMatchObject({ name: "Test Home", time_zone: "Asia/Tokyo" });
  expect((await people(second)).map((person) => person.display_name)).toEqual(["Organiser"]);
});

test("a changed time zone moves \"today\" for stock at once, without a restart", async () => {
  // Twenty-six hours apart, so it is never the same day in both.
  const host = await createHost(configFor({ GRAMSTOCK_DEV_TIME_ZONE: "Etc/GMT+12" }));
  const milk = newId(FoodId);
  await call(host, "POST", "/catalog/foods", { kind: "product", id: milk, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
  await call(host, "PUT", `/stock/foods/${milk}/shelf-life`, { expected_updated_at: null, pick: { kind: "own", values: { date_type: "best_before", sealed: { amount: 1, unit: "day" } } } });
  /** A package added now is dated the day after today. */
  const today = async () => {
    const added = await call(host, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: milk });
    return z.array(z.object({ date: z.string() })).parse(added.json)[0]?.date;
  };
  const west = await today();
  const before = await household(host);
  await call(host, "PUT", "/identity/household", { name: before.name, time_zone: "Pacific/Kiritimati", expected_updated_at: before.updated_at });
  const east = await today();
  expect(west).toBeDefined();
  expect(east).not.toBe(west);
});

test("a database from before there were people keeps what it has and gains one person", async () => {
  const first = await createHost(configFor());
  const milk = newId(FoodId);
  await call(first, "POST", "/catalog/foods", { kind: "product", id: milk, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
  await call(first, "PUT", `/stock/foods/${milk}/shelf-life`, { expected_updated_at: null, pick: { kind: "ask", date_type: "best_before" } });
  expect((await call(first, "POST", "/stock/packages", { ids: [newId(PackageId)], product_id: milk, date: "2027-01-15" })).status).toBe(200);
  first.db.$client.close();
  const old = new Database(join(folder, "host.sqlite"));
  for (const table of ["identity_credential", "identity_session", "identity_invite", "identity_user", "identity_household", "identity_person", "identity_event", "identity_migrations"]) {
    old.run(`DROP TABLE ${table}`);
  }
  old.run("DELETE FROM host_module WHERE module = 'identity'");
  old.close();

  const second = await createHost(configFor());
  expect((await call(second, "GET", `/catalog/foods/${milk}`)).status).toBe(200);
  expect((await call(second, "GET", `/stock/packages?product_id=${milk}`)).json).toHaveLength(1);
  expect((await people(second)).map((person) => person.id)).toEqual([DEV_PERSON]);
});

test("a removed person is out of the list but still readable, and a refusal has its status", async () => {
  const host = await createHost(configFor());
  const id = newId(PersonId);
  expect((await call(host, "POST", "/identity/people", { id, display_name: "Test Child" })).status).toBe(200);
  expect((await call(host, "POST", `/identity/people/${id}/archive`)).status).toBe(200);
  expect(await people(host)).toHaveLength(1);
  expect((await call(host, "GET", "/identity/people?include_removed=true")).json).toHaveLength(2);
  expect((await call(host, "GET", `/identity/people/${id}`)).status).toBe(200);
  const refused = await call(host, "POST", `/identity/people/${DEV_PERSON}/archive`);
  expect(refused).toMatchObject({ status: 422, json: { data: { code: "cannot_remove_self" } } });
});
