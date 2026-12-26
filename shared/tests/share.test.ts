// Sharing stock between demands when a source is measured the other way from a demand (B8).
import { expect, test } from "bun:test";
import { coveredBy, shareOut } from "../src/share.ts";
import type { Demand } from "../src/share.ts";

/** A demand in g on ml sources at 0.9 g/ml. */
const inGrams = (key: string, wanted: number, sources: string[]): Demand<string, string> => ({ key, wanted, sources, products: 2, exact: false, rate: () => 0.9 });

test("a demand is covered in its own unit by what is taken in the source's", () => {
  const demand = inGrams("oils", 55_000, ["a"]);
  const taken = shareOut([demand], new Map([["a", 500_000]])).get("oils") ?? new Map<string, number>();
  expect([...taken]).toEqual([["a", 61_111]]);
  expect(coveredBy(demand, taken)).toBe(55_000);
});

test("a demand in ml moves a demand in g to another source, and neither counts the other's", () => {
  // Both could use a; the exact one in ml goes first, so the one in g gets what is left and then b.
  const exact: Demand<string, string> = { key: "a", wanted: 400_000, sources: ["a"], products: 1, exact: true };
  const demand = inGrams("oils", 180_000, ["a", "b"]);
  const taken = shareOut([demand, exact], new Map([["a", 500_000], ["b", 500_000]]));
  expect([...(taken.get("a") ?? [])]).toEqual([["a", 400_000]]);
  expect([...(taken.get("oils") ?? [])]).toEqual([["a", 100_000], ["b", 100_000]]);
});

test("what isn't there is short", () => {
  const demand = inGrams("oils", 1_000_000, ["a"]);
  const taken = shareOut([demand], new Map([["a", 500_000]])).get("oils") ?? new Map<string, number>();
  expect(coveredBy(demand, taken)).toBe(450_000);
});
