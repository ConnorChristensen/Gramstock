// Nutrition over HTTP on the real modules: a person turns it on and saves a product's values, and the registry and
// event feed know the module.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { FoodId, newId } from "@gramstock/shared/ids";
import { loadConfig } from "../src/config.ts";
import { createHost } from "../src/main.ts";

const folder = mkdtempSync(join(tmpdir(), "gramstock-nutrition-"));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

test("a food's values are saved and read once the person has nutrition on", async () => {
  const { app } = await createHost(loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "host.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London", GRAMSTOCK_DEV_LOCALE: "en-AU" }));
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await app.request(path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    const json: unknown = text === "" ? undefined : JSON.parse(text);
    return { status: response.status, json };
  };
  const oats = newId(FoodId);
  expect((await call("POST", "/catalog/foods", { kind: "product", id: oats, name: "Test oats", measure: "g", loose: true })).status).toBe(200);

  const off = await call("GET", `/nutrition/foods/${oats}/values`);
  expect(off).toMatchObject({ status: 403, json: { data: { code: "nutrition_off" } } });

  expect(await call("PUT", "/nutrition/settings", { tracking: true, expected_updated_at: null })).toMatchObject({ status: 200, json: { tracking: true, energy_unit: "kJ" } });
  const values = [{ code: "energy_kcal", per_100: 370.5, source: "label" }];
  expect(await call("PUT", `/nutrition/foods/${oats}/values`, { values, expected_updated_at: null })).toMatchObject({ status: 200 });
  expect(await call("GET", `/nutrition/foods/${oats}/values`)).toMatchObject({ status: 200, json: { values } });

  const events = z.array(z.object({ type: z.string() })).parse((await call("GET", "/events")).json);
  const types = events.map((event) => event.type);
  expect(types).toContain("nutrition.settings.changed");
  expect(types).toContain("nutrition.food_values.changed");
});
