import { expect, test } from "bun:test";
import { contextFor, newFixture, refusal } from "./support.ts";

test("B19: someone who never chose has the default pattern", async () => {
  const fixture = newFixture();
  expect(await fixture.catalog.personSettings(fixture.home)).toEqual({ product_name_format: "{name} - {amount} - ({brand})", updated_at: null });
});

test("B19: each person's pattern is their own", async () => {
  const fixture = newFixture();
  await fixture.catalog.updatePersonSettings(fixture.home, { expected_updated_at: null, product_name_format: "  {brand} {name}  " });
  expect<string>((await fixture.catalog.personSettings(fixture.home)).product_name_format).toBe("{brand} {name}");
  expect<string>((await fixture.catalog.personSettings(contextFor())).product_name_format).toBe("{name} - {amount} - ({brand})");
});

test("B19: a pattern without {name} is refused", async () => {
  const fixture = newFixture();
  expect(await refusal(() => fixture.catalog.updatePersonSettings(fixture.home, { expected_updated_at: null, product_name_format: "{brand} {amount}" }))).toEqual({
    code: "invalid_input",
    field: "product_name_format",
    reason: "name_placeholder_missing",
  });
});

test("rule 6.12: a change is checked against the version read, and repeating one changes nothing", async () => {
  const fixture = newFixture();
  const first = await fixture.catalog.updatePersonSettings(fixture.home, { expected_updated_at: null, product_name_format: "{name}" });
  fixture.advance(1000);
  expect(await fixture.catalog.updatePersonSettings(fixture.home, { expected_updated_at: null, product_name_format: "{name}" })).toEqual(first);
  expect(await refusal(() => fixture.catalog.updatePersonSettings(fixture.home, { expected_updated_at: null, product_name_format: "{brand} {name}" }))).toEqual({
    code: "settings_changed_since_read",
    current_updated_at: first.updated_at,
  });
  const events = await fixture.catalog.listEvents(fixture.home, { after: null, limit: 10 });
  expect(events.map((event) => event.type)).toEqual(["catalog.settings.changed"]);
});

test("changing the pattern needs permission to write", async () => {
  const fixture = newFixture();
  const reader = contextFor(["catalog:read"]);
  expect(await refusal(() => fixture.catalog.updatePersonSettings(reader, { expected_updated_at: null, product_name_format: "{name}" }))).toEqual({ code: "permission_denied", permission: "catalog:write" });
});
