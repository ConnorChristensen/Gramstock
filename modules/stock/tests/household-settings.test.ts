// Tests of the household's stock settings (C4, D14): caution and the daily reminder time.
import { expect, test } from "bun:test";
import { UpdateHouseholdSettingsInput } from "@gramstock/stock-contract/inputs";
import { newFixture, refusal } from "./support.ts";

test("C4: a household that never changed its settings has typical caution and no reminder", async () => {
  const fixture = newFixture();
  expect(await fixture.stock.householdSettings(fixture.home)).toEqual({ caution: "typical", reminder_time: null, printed_date_order: "dmy", updated_at: null });
});

test("C4, D14: caution and reminder time are changed, and read back", async () => {
  const fixture = newFixture();
  const saved = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "cautious", printed_date_order: "dmy", reminder_time: "08:30" });
  expect(saved).toMatchObject({ caution: "cautious", reminder_time: "08:30" });
  expect(saved.updated_at).not.toBeNull();
  expect(await fixture.stock.householdSettings(fixture.home)).toEqual(saved);
});

test("C4: caution is one of cautious, typical, relaxed", () => {
  expect(UpdateHouseholdSettingsInput.safeParse({ expected_updated_at: null, caution: "reckless", printed_date_order: "dmy" }).success).toBe(false);
  for (const caution of ["cautious", "typical", "relaxed"]) {
    expect(UpdateHouseholdSettingsInput.safeParse({ expected_updated_at: null, caution, printed_date_order: "dmy" }).success).toBe(true);
  }
});

test("D14: a reminder time is HH:MM on a 24-hour clock", async () => {
  const fixture = newFixture();
  for (const bad of ["8:30", "24:00", "08:60", "0830", "8am", ""]) {
    expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "typical", printed_date_order: "dmy", reminder_time: bad }))).toMatchObject({
      code: "invalid_input",
      field: "reminder_time",
    });
  }
  const midnight = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "typical", printed_date_order: "dmy", reminder_time: "00:00" });
  expect(midnight.reminder_time).toBe("00:00");
});

test("rule 6.12: changing settings checks the version that was read; repeating a change that went through is fine", async () => {
  const fixture = newFixture();
  const first = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "relaxed", printed_date_order: "dmy" });
  expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "cautious", printed_date_order: "dmy" }))).toEqual({
    code: "settings_changed_since_read",
    current_updated_at: first.updated_at,
  });
  fixture.advance(1000);
  const second = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, caution: "cautious", printed_date_order: "dmy" });
  expect(second.caution).toBe("cautious");
  expect(second.updated_at !== null && first.updated_at !== null && second.updated_at > first.updated_at).toBe(true);
  expect(await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, caution: "cautious", printed_date_order: "dmy" })).toEqual(second);
});

test("C6: the printed date order is day-month-year until changed, and changing it needs the version that was read", async () => {
  const fixture = newFixture();
  const first = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, caution: "typical", printed_date_order: "dmy" });
  expect(first.printed_date_order).toBe("dmy");
  fixture.advance(1000);
  const second = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, caution: "typical", printed_date_order: "mdy" });
  expect(second.printed_date_order).toBe("mdy");
  expect((await fixture.stock.householdSettings(fixture.home)).printed_date_order).toBe("mdy");
  expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, caution: "typical", printed_date_order: "dmy" }))).toEqual({
    code: "settings_changed_since_read",
    current_updated_at: second.updated_at,
  });
  expect(UpdateHouseholdSettingsInput.safeParse({ expected_updated_at: null, caution: "typical", printed_date_order: "ymd" }).success).toBe(false);
});
