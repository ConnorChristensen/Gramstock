// Rule 6.11: every change publishes one event; a repeated or refused request publishes none.
import { expect, test } from "bun:test";
import { newFixture, refusal } from "./support.ts";

test("turning AI on and off publishes once each, and is checked against what was read", async () => {
  const fixture = newFixture();
  const { ai, home } = fixture;
  const count = async () => (await ai.listEvents(home, {})).length;
  const on = await fixture.turnOn();
  expect(on.enabled).toBe(true);
  expect(await count()).toBe(1);
  await fixture.turnOn();
  expect(await count()).toBe(1);
  expect(await refusal(() => ai.updateSettings(home, { enabled: false, expected_updated_at: null }))).toEqual({ code: "changed_since_read", current_updated_at: on.updated_at });
  await ai.updateSettings(home, { enabled: false, expected_updated_at: on.updated_at });
  expect(await count()).toBe(2);
  fixture.advance(31 * 86_400_000);
  expect(await ai.pruneEvents()).toBe(2);
});
