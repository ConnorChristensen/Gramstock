import { expect, test } from "bun:test";
import { PackageWire } from "@gramstock/stock-contract/wire";
import { cameraRead, isNewScan, packageToOpen, readTypedBarcode, SAME_CODE_MS } from "../src/scan-model.ts";

test("the same code seen again within a few seconds is the same scan, another code or a later one is new", () => {
  expect(isNewScan(null, "123", 0)).toBe(true);
  expect(isNewScan({ code: "123", at: 1000 }, "123", 1000 + SAME_CODE_MS - 1)).toBe(false);
  expect(isNewScan({ code: "123", at: 1000 }, "123", 1000 + SAME_CODE_MS)).toBe(true);
  expect(isNewScan({ code: "123", at: 1000 }, "456", 1001)).toBe(true);
});

test("a barcode held up to the camera is one scan however long it stays there", () => {
  let read = cameraRead(null, "123", 0);
  expect(read.isNew).toBe(true);
  for (let now = 250; now <= SAME_CODE_MS * 3; now += 250) {
    read = cameraRead(read.last, "123", now);
    expect(read.isNew).toBe(false);
  }
  expect(cameraRead(read.last, "123", read.last.at + SAME_CODE_MS).isNew).toBe(true);
});

test("a typed barcode is trimmed, and must be one word of 1 to 64 characters", () => {
  expect(readTypedBarcode("  4006381333931 ")).toEqual({ ok: true, code: "4006381333931" });
  expect(readTypedBarcode("")).toEqual({ ok: false });
  expect(readTypedBarcode("12 34")).toEqual({ ok: false });
  expect(readTypedBarcode("1".repeat(65))).toEqual({ ok: false });
  expect(readTypedBarcode("1".repeat(64))).toEqual({ ok: true, code: "1".repeat(64) });
});

/** A package as the API sends it, read through the contract's schema so its IDs and times are the real types. */
function pack(id: string, patch: Record<string, unknown>): PackageWire {
  return PackageWire.parse({
    id,
    product_id: "01900000-0000-7000-8000-000000000001",
    size: 1000,
    remaining: 1000,
    opened_at: null,
    frozen: false,
    frozen_at: null,
    thawed_at: null,
    date: null,
    date_origin: "printed",
    added_via: "manual",
    cook_id: null,
    removed_at: null,
    removed_as: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...patch,
  });
}

test("an open scan opens the first sealed package in the order deductions draw, skipping open, frozen and empty ones", () => {
  const opened = pack("01900000-0000-7000-8000-0000000000a1", { opened_at: "2026-12-02T00:00:00.000Z" });
  const frozen = pack("01900000-0000-7000-8000-0000000000b2", { frozen: true });
  const empty = pack("01900000-0000-7000-8000-0000000000c3", { remaining: 0 });
  const sealed = pack("01900000-0000-7000-8000-0000000000d4", {});
  const later = pack("01900000-0000-7000-8000-0000000000e5", {});
  expect(packageToOpen([opened, frozen, empty, sealed, later])?.id).toBe(sealed.id);
  expect(packageToOpen([opened, frozen, empty])).toBeNull();
  expect(packageToOpen([])).toBeNull();
});
