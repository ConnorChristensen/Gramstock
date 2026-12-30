// K: AI is off until an organiser turns it on.
import { expect, test } from "bun:test";
import { contextFor, newFixture, refusal } from "./support.ts";

test("AI is off until turned on, and the settings say who answers", async () => {
  const fixture = newFixture();
  expect(await fixture.ai.getSettings(fixture.home)).toEqual({ enabled: false, provider: { name: "test", model: "test-model" }, updated_at: null });
  expect((await fixture.turnOn()).enabled).toBe(true);
  const unset = newFixture({ provider: false });
  expect((await unset.ai.getSettings(unset.home)).provider).toBeNull();
});

test("only an organiser changes the settings, and reading them needs the right to", async () => {
  const { ai } = newFixture();
  expect(await refusal(() => ai.updateSettings(contextFor(undefined, "member"), { enabled: true, expected_updated_at: null }))).toEqual({ code: "owner_only" });
  expect(await refusal(() => ai.updateSettings(contextFor(["ai:read"]), { enabled: true, expected_updated_at: null }))).toEqual({ code: "permission_denied", permission: "ai:write" });
  expect(await refusal(() => ai.getSettings(contextFor([])))).toEqual({ code: "permission_denied", permission: "ai:read" });
});
