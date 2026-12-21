// Pseudo-locales keep each message's ICU parameters while accenting, lengthening and (en-XB) forcing it right to left.
import { expect, test } from "bun:test";
import { isRightToLeft, pseudoLocalize } from "../src/pseudo-locale.ts";

test("accents letters, adds about 40 % more text, and leaves arguments alone", () => {
  expect<string>(pseudoLocalize("Hello {name}", "en-XA")).toBe("Ĥéłłó {name}~~");
});

test("accents the text inside plural cases but not the selectors, the # or the argument names", () => {
  expect<string>(pseudoLocalize("{count, plural, one {# day} other {# days}}", "en-XA")).toBe("{count, plural, one {# ðàý} other {# ðàýš}}~~~");
  expect<string>(pseudoLocalize("{count, plural, one {{name} day} other {days}}", "en-XA")).toContain("{name}");
});

test("en-XB wraps the same text in a right-to-left override", () => {
  expect<string>(pseudoLocalize("Hi", "en-XB")).toBe("\u202EĤí~\u202C");
  expect(isRightToLeft("en-XB")).toBe(true);
  expect(isRightToLeft("en-XA")).toBe(false);
  expect(isRightToLeft("nl")).toBe(false);
});
