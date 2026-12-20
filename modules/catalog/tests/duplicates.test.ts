// Tests of the duplicate warning (B15), the deterministic part: the same words after ignoring case,
// accents, punctuation and word order. The near-miss part ("Cumin" / "Cumin ground") is an open
// question in docs/features/b-foods/erd.md, so the last test pins that it is not matched.
import { expect, test } from "bun:test";
import { duplicateKey } from "../src/duplicates.ts";
import { makeCategory, makeProduct, namesOf, newFixture } from "./support.ts";

test("B15: names with the same words in another case match", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Test Butter");
  expect(namesOf(await fixture.catalog.findDuplicates(fixture.home, { name: "TEST BUTTER" }))).toEqual(["Test Butter"]);
});

test("B15: names that differ only by accents match", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Test Crème fraîche");
  expect(namesOf(await fixture.catalog.findDuplicates(fixture.home, { name: "test creme fraiche" }))).toEqual(["Test Crème fraîche"]);
});

test("B15: the same words in another order match, with punctuation ignored", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Butter, unsalted");
  expect(namesOf(await fixture.catalog.findDuplicates(fixture.home, { name: "Unsalted butter" }))).toEqual(["Butter, unsalted"]);
});

test("B15: products and categories both count, and the matches are listed by name", async () => {
  const fixture = newFixture();
  await makeCategory(fixture, "Pasta Test");
  await makeProduct(fixture, "test pasta");
  expect(namesOf(await fixture.catalog.findDuplicates(fixture.home, { name: "Test Pasta" }))).toEqual(["Pasta Test", "test pasta"]);
});

test("B15: different words, archived foods and other households' foods don't match", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Test Butter Salted");
  const old = await makeProduct(fixture, "Test Margarine");
  await fixture.catalog.archiveFood(fixture.home, { id: old });
  await fixture.catalog.createFood(fixture.other, { kind: "product", id: old, name: "Test Cheese", measure: "g" });
  expect(await fixture.catalog.findDuplicates(fixture.home, { name: "Test Butter" })).toEqual([]);
  expect(await fixture.catalog.findDuplicates(fixture.home, { name: "Test Margarine" })).toEqual([]);
  expect(await fixture.catalog.findDuplicates(fixture.home, { name: "Test Cheese" })).toEqual([]);
});

test("B15 open question: a near-miss like Cumin and Cumin ground is not matched until a rule exists", async () => {
  const fixture = newFixture();
  await makeProduct(fixture, "Cumin ground");
  expect(await fixture.catalog.findDuplicates(fixture.home, { name: "Cumin" })).toEqual([]);
});

test("a name with no words compares as its folded text", () => {
  expect(duplicateKey("!!!")).toBe("!!!");
  expect(duplicateKey("  ")).toBe("  ");
  expect(duplicateKey("B, A")).toBe("a b");
});
