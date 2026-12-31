import { expect, test } from "vitest";
import { safeNext } from "../src/session.ts";

test("after signing in the app goes only to an address of its own", () => {
  expect(safeNext("/stock?filter=expired")).toBe("/stock?filter=expired");
  for (const next of [undefined, "", "stock", "https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "/.//evil.test", "/sign-in", "/join/abc"]) {
    expect(safeNext(next)).toBe("/");
  }
});
