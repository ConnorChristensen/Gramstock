// The development confirmation before a barcode is looked up on Open Food Facts: declining sends nothing, and a production build never asks.
import { afterEach, expect, test, vi } from "vitest";
import { findBarcode } from "../src/lookup/find-barcode.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("in development, declining the dialog sends no request, and accepting sends it", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const fetchMock = vi.fn(() => Promise.resolve(Response.json({ status: "not_found" })));
  vi.stubGlobal("fetch", fetchMock);
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  expect(await findBarcode("5449000000996")).toEqual({ status: "unavailable", reason: "declined" });
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Why:"));
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("If you cancel:"));
  expect(fetchMock).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  expect(await findBarcode("5449000000996")).toEqual({ status: "not_found" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("outside development it never asks", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(Response.json({ status: "not_found" }))));
  const confirm = vi.fn(() => false);
  vi.stubGlobal("confirm", confirm);
  expect(await findBarcode("5449000000996")).toEqual({ status: "not_found" });
  expect(confirm).not.toHaveBeenCalled();
});
