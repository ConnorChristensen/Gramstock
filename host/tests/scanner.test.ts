// The phone scanner (D17), against the real modules on a SQLite file.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FoodId, newId, PackageId } from "@gramstock/shared/ids";
import { ScannerState, ScanResult } from "@gramstock/shared/scanner";
import type { ScanMode } from "@gramstock/shared/scanner";
import { loadConfig } from "../src/config.ts";
import { createHost } from "../src/main.ts";

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "gramstock-scanner-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const CODE = "4000000000001";

async function setup() {
  const config = loadConfig({ GRAMSTOCK_DEV_MODE: "1", DATABASE_URL: `file:${join(folder, "scanner.sqlite")}`, GRAMSTOCK_DEV_TIME_ZONE: "Europe/London" });
  const { app, catalog, stock, contextOf } = await createHost(config);
  const context = await contextOf();
  const id = newId(FoodId);
  await catalog.createFood(context, { kind: "product", id, name: "Test Milk 1 L", measure: "ml", package_size: 1000 });
  await catalog.setBarcode(context, { barcode: CODE, product_id: id, amount: 1000 });

  await stock.setFoodShelfLife(context, { food_id: id, expected_updated_at: null, date_type: "best_before" });
  const send = (method: string, path: string, body?: unknown, type = "application/json") =>
    app.request(`/scanner${path}`, { method, ...(body === undefined ? {} : { headers: { "content-type": type }, body: JSON.stringify(body) }) });
  const mode = async (next: ScanMode) => ScannerState.parse(await (await send("PUT", "/mode", { mode: next })).json());
  // What Binary Eye sends has more fields than the barcode.
  const scan = async (content = CODE) => ScanResult.parse(await (await send("POST", "/scans", { content, format: "EAN13", timestamp: "2026-12-24 00:45:12:875" })).json());
  const state = async () => ScannerState.parse(await (await send("GET", "")).json());
  const live = () => stock.listPackages(context, { product_id: id });
  const add = () => stock.addPackages(context, { ids: [newId(PackageId)], product_id: id, date: "2027-03-15" });
  const shelfLife = async (patch: { sealed_days: number }) => {
    const current = await stock.getFoodShelfLife(context, { food_id: id });
    await stock.setFoodShelfLife(context, { food_id: id, expected_updated_at: current?.updated_at ?? null, date_type: "best_before", ...patch });
  };
  return { send, mode, scan, state, live, add, shelfLife };
}

test("D1: a scan-in with a default shelf life is added at once", async () => {
  const { scan, state, live, shelfLife } = await setup();
  await shelfLife({ sealed_days: 7 });
  expect((await scan()).outcome).toMatchObject({ kind: "added", product: { name: "Test Milk 1 L" } });
  expect((await state()).waiting).toHaveLength(0);
  expect(await live()).toHaveLength(1);
});

test("a scan-in with no default waits for its date until a screen dismisses it, and adds nothing by itself", async () => {
  const { scan, state, send, live } = await setup();
  expect((await scan()).outcome).toMatchObject({ kind: "waiting", product: { name: "Test Milk 1 L" } });
  const [waiting] = (await state()).waiting;
  expect(waiting?.package_id).toBeString();
  expect(await live()).toHaveLength(0);
  await send("DELETE", `/waiting/${waiting?.id ?? ""}`);
  expect((await state()).waiting).toHaveLength(0);
});

test("the mode chosen last decides, and each scan acts once", async () => {
  const { mode, scan, add, live } = await setup();
  await add();
  await add();
  await add();
  await mode("out");
  await mode("open");
  expect((await scan()).outcome.kind).toBe("opened");
  expect((await live()).filter((pack) => pack.opened_at !== null)).toHaveLength(1);
  await mode("bin");
  expect((await scan()).outcome).toMatchObject({ kind: "taken_out", binned: true });
  expect(await live()).toHaveLength(2);
  await mode("out");
  await Promise.all([scan(), scan()]);
  expect(await live()).toHaveLength(0);
  expect((await scan()).outcome).toMatchObject({ kind: "refused", error: { code: "no_package_to_remove" } });
});

test("says when a barcode is unknown", async () => {
  const { scan } = await setup();
  expect((await scan("4999999999999")).outcome).toEqual({ kind: "unknown" });
});

test("refuses a body that isn't JSON or has no barcode, and an unknown mode", async () => {
  const { send } = await setup();
  expect((await send("POST", "/scans", { content: CODE }, "text/plain")).status).toBe(400);
  expect((await send("POST", "/scans", { content: "12 34" })).status).toBe(400);
  expect((await send("PUT", "/mode", { mode: "eat" })).status).toBe(400);
});
