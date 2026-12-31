// Tests of the household's stock settings (C4, D14): the daily reminder time and the order printed dates are typed in.
import { expect, test } from "bun:test";
import { UpdateHouseholdSettingsInput } from "@gramstock/stock-contract/inputs";
import { newFixture, refusal } from "./support.ts";

test("D14: a household that never changed its settings has no reminder and types dates day-month-year", async () => {
  const fixture = newFixture();
  expect(await fixture.stock.householdSettings(fixture.home)).toEqual({ reminder_time: null, printed_date_order: "dmy", expiring_soon_days: 7, updated_at: null });
});

test("D14: a reminder time is saved and read back", async () => {
  const fixture = newFixture();
  const saved = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: "08:30" });
  expect(saved).toMatchObject({ reminder_time: "08:30" });
  expect(saved.updated_at).not.toBeNull();
  expect(await fixture.stock.householdSettings(fixture.home)).toEqual(saved);
});

test("D14: a reminder time is HH:MM on a 24-hour clock", async () => {
  const fixture = newFixture();
  for (const bad of ["8:30", "24:00", "08:60", "0830", "8am", ""]) {
    expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: bad }))).toMatchObject({
      code: "invalid_input",
      field: "reminder_time",
    });
  }
  const midnight = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: "00:00" });
  expect(midnight.reminder_time).toBe("00:00");
});

test("rule 6.12: changing settings checks the version that was read; repeating a change that went through is fine", async () => {
  const fixture = newFixture();
  const first = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7 });
  expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: "08:00" }))).toEqual({
    code: "settings_changed_since_read",
    current_updated_at: first.updated_at,
  });
  fixture.advance(1000);
  const second = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: "08:00" });
  expect(second.reminder_time).toBe("08:00");
  expect(second.updated_at !== null && first.updated_at !== null && second.updated_at > first.updated_at).toBe(true);
  expect(await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, printed_date_order: "dmy", expiring_soon_days: 7, reminder_time: "08:00" })).toEqual(second);
});

test("C6: the printed date order is day-month-year until changed, and changing it needs the version that was read", async () => {
  const fixture = newFixture();
  const first = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: null, printed_date_order: "dmy", expiring_soon_days: 7 });
  expect(first.printed_date_order).toBe("dmy");
  fixture.advance(1000);
  const second = await fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, printed_date_order: "mdy", expiring_soon_days: 7 });
  expect(second.printed_date_order).toBe("mdy");
  expect((await fixture.stock.householdSettings(fixture.home)).printed_date_order).toBe("mdy");
  expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { expected_updated_at: first.updated_at, printed_date_order: "dmy", expiring_soon_days: 7 }))).toEqual({
    code: "settings_changed_since_read",
    current_updated_at: second.updated_at,
  });
  expect(UpdateHouseholdSettingsInput.safeParse({ expected_updated_at: null, printed_date_order: "ymd", expiring_soon_days: 7 }).success).toBe(false);
});

test("D14: expiring soon starts 7 days before until the household says otherwise, from 0 to 365", async () => {
  const fixture = newFixture();
  const settings = { expected_updated_at: null, printed_date_order: "dmy" as const };
  for (const bad of [-1, 366, 1.5]) {
    expect(await refusal(() => fixture.stock.updateHouseholdSettings(fixture.home, { ...settings, expiring_soon_days: bad }))).toMatchObject({ code: "invalid_input", field: "expiring_soon_days" });
  }
  const saved = await fixture.stock.updateHouseholdSettings(fixture.home, { ...settings, expiring_soon_days: 0 });
  expect(saved.expiring_soon_days).toBe(0);
  expect(await fixture.stock.householdSettings(fixture.home)).toEqual(saved);
});

test("only an organiser changes the household's stock settings, and anyone reads them", async () => {
  const fixture = newFixture();
  const member = { ...fixture.home, role: "member" as const };
  expect(await refusal(() => fixture.stock.updateHouseholdSettings(member, { expected_updated_at: null, printed_date_order: "mdy", expiring_soon_days: 3 }))).toEqual({ code: "owner_only" });
  expect(await fixture.stock.householdSettings(member)).toMatchObject({ printed_date_order: "dmy", updated_at: null });
});
