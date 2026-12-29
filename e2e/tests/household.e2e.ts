// The household in settings (A2, A5, A11). There is one household and one "you" for the whole run, and five projects
// at once, so what changes them saves the same value in each: the same again changes nothing and can't be stale.
import { expect, test } from "@playwright/test";
import { identityMessages, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

test("adds someone without a login, renames them and removes them", async ({ page, locale }) => {
  const t = identityMessages(languageOf(locale));
  const name = uniqueName("Child");
  const renamed = uniqueName("Kid");
  await page.goto("/settings");
  const members = page.getByRole("region", { name: t("members_title") });
  const row = (who: string) => members.getByRole("listitem").filter({ hasText: who });
  const nameBox = page.getByRole("dialog").getByRole("textbox", { name: t("name_label") });

  await members.getByRole("button", { name: t("add_without_login") }).click();
  await nameBox.fill(name);
  await page.getByRole("dialog").getByRole("button", { name: t("add"), exact: true }).click();
  await expect(row(name)).toContainText(t("role_member"));
  await expect(row(name).locator("[data-slot=person-mark]")).toHaveAttribute("data-colour", /^(blue|green|yellow|orange|pink|violet)$/u);

  await row(name).getByRole("button", { name: t("person_actions", { name }) }).click();
  await page.getByRole("menuitem", { name: t("rename") }).click();
  await nameBox.fill(renamed);
  await page.getByRole("dialog").getByRole("button", { name: t("save") }).click();
  await expect(row(renamed)).toBeVisible();
  await expect(row(name)).toHaveCount(0);

  await row(renamed).getByRole("button", { name: t("person_actions", { name: renamed }) }).click();
  await page.getByRole("menuitem", { name: t("remove") }).click();
  await page.getByRole("dialog").getByRole("button", { name: t("remove"), exact: true }).click();
  // The open dialog hides the page, so the row is only looked for once it has closed, which is once the removal is saved.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(renamed)).toHaveCount(0);
  await page.reload();
  await expect(members.getByRole("listitem").first()).toBeVisible();
  await expect(row(renamed)).toHaveCount(0);
});

test("chooses your colour, which the members list then shows", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = identityMessages(language);
  await page.goto("/settings");
  await page.getByRole("tab", { name: stockMessages(language)("settings_tab_personal") }).click();
  const colours = page.getByRole("form", { name: t("colour_title") });
  // The radio itself is hidden from view: its circle is what is pressed.
  await colours.locator("label:has([data-colour=violet])").click();
  await colours.getByRole("button", { name: t("save") }).click();
  await expect(colours.getByText(t("saved"))).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: stockMessages(language)("settings_tab_personal") }).click();
  await expect(colours.getByRole("radio", { name: t("colour_violet") })).toBeChecked();
  await page.getByRole("tab", { name: stockMessages(language)("settings_tab_household") }).click();
  const you = page.getByRole("region", { name: t("members_title") }).getByRole("listitem").first();
  await expect(you.locator("[data-slot=person-mark]")).toHaveAttribute("data-colour", "violet");
});

test("renames the household, whose name the side bar shows", async ({ page, locale, isMobile }) => {
  const t = identityMessages(languageOf(locale));
  const household = "Test Household";
  await page.goto("/settings");
  const card = page.getByRole("form", { name: t("household_title") });
  await card.getByRole("textbox", { name: t("name_label") }).fill(household);
  await card.getByRole("button", { name: t("save") }).click();
  await expect(card.getByText(t("saved"))).toBeVisible();
  // A phone has no side bar.
  if (!isMobile) {
    await expect(page.locator("[data-slot=household-name]")).toHaveText(household);
  }
  await page.reload();
  await expect(card.getByRole("textbox", { name: t("name_label") })).toHaveValue(household);
});
