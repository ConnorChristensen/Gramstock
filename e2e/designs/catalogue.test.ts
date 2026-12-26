import { describe, expect, test } from "bun:test";
import { batchesOf, designsOf, filesOf, fingerprintOf, isListed, listingOf, partsOf } from "./catalogue.ts";

const pages = [{ id: "desktop", name: "Desktop" }, { id: "phone", name: "Phone" }];
const board = (title: string, page = "desktop", h = 800): object => ({ page, title, w: 1280, h, x: 0, y: 0 });

describe("designsOf", () => {
  test("names a picture after the design's page and title, in a fixed order", () => {
    const boards = { "Plan.dc.html": board("Week plan"), "Main.dc.html": board("Stock, all"), "Phone-Plan.dc.html": board("Phone · plan", "phone") };
    expect(designsOf({ pages, boards }).map(({ file, picture }) => [file, picture])).toEqual([
      ["Main.dc.html", "Desktop/Stock, all.png"],
      ["Plan.dc.html", "Desktop/Week plan.png"],
      ["Phone-Plan.dc.html", "Phone/Phone · plan.png"],
    ]);
  });

  test("refuses two designs with one picture, whatever their capitals", () => {
    expect(() => designsOf({ pages, boards: { "A.dc.html": board("Home"), "B.dc.html": board("home") } })).toThrow("both called");
  });

  test.each(["", "../secret", "a/b", ".hidden", "a:b", " Home"])("refuses the title %p", (title) => {
    expect(() => designsOf({ pages, boards: { "A.dc.html": board(title) } })).toThrow("can't be a file name");
  });

  test("refuses a file outside the folder and an unknown page", () => {
    expect(() => designsOf({ pages, boards: { "../A.dc.html": board("A") } })).toThrow("Not a design's file name");
    expect(() => designsOf({ pages, boards: { "A.dc.html": board("A", "tablet") } })).toThrow("doesn't list");
  });
});

describe("a design's parts", () => {
  const sources = new Map([
    ["Variant.dc.html", `<dc-import name="Plan" detail="{{ true }}"></dc-import>`],
    ["Plan.dc.html", `<p>Plan</p><dc-import hint-size="1px" name="Panel"></dc-import><dc-import name="Panel"></dc-import>`],
    ["Panel.dc.html", `<dc-import name="Plan"></dc-import>`],
    ["Other.dc.html", "<p>Other</p>"],
  ]);
  const [variant] = designsOf({ pages, boards: { "Variant.dc.html": board("Variant") } });
  if (variant === undefined) {
    throw new Error("no design");
  }

  test("are found once each, through other parts and round a loop", () => {
    expect(partsOf(sources.get("Plan.dc.html") ?? "")).toEqual(["Panel.dc.html"]);
    expect(filesOf("Variant.dc.html", sources)).toEqual(["Panel.dc.html", "Plan.dc.html", "Variant.dc.html"]);
  });

  test("change its fingerprint, and other files don't", () => {
    const now = fingerprintOf(variant, sources);
    expect(fingerprintOf(variant, new Map([...sources].reverse()))).toBe(now);
    expect(fingerprintOf(variant, new Map([...sources, ["Other.dc.html", "new"]]))).toBe(now);
    expect(fingerprintOf(variant, new Map([...sources, ["Panel.dc.html", "new"]]))).not.toBe(now);
    expect(fingerprintOf({ ...variant, height: 900 }, sources)).not.toBe(now);
    const without = new Map([...sources].filter(([name]) => name !== "Panel.dc.html"));
    expect(fingerprintOf(variant, without)).not.toBe(now);
  });
});

test("batchesOf keeps every file, in order", () => {
  expect(batchesOf(["a", "b", "c"], 2)).toEqual([["a", "b"], ["c"]]);
  expect(batchesOf([], 2)).toEqual([]);
});

describe("a listing", () => {
  test("gives each file's hash, and matches only that text", () => {
    const listing = listingOf("canvas.json 0123456789\nPlan.dc.html 2cf24dba\n");
    expect([...listing]).toEqual([["canvas.json", "0123456789"], ["Plan.dc.html", "2cf24dba"]]);
    expect(isListed("hello", "2cf24dba")).toBe(true);
    expect(isListed("hello!", "2cf24dba")).toBe(false);
  });

  test.each(["Plan.dc.html 2cf24dba", "canvas.json 2cf2", "canvas.json 2cf24dba\n../x.dc.html 2cf24dba", "canvas.json 2cf24dba\ncanvas.json 2cf24dba"])("refuses %p", (text) => {
    expect(() => listingOf(text)).toThrow("isting");
  });
});
