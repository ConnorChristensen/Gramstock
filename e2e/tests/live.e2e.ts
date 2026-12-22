// Live updates (J8) with two people on two phones: each is a browser context of its own, so they share nothing but the host.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { catalogMessages, dateIn, seedPackage, seedProduct, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

/** A second person's browser, set up like the first one (the same language and screen). */
async function anotherPerson(browser: Browser, first: Page, locale: string | undefined): Promise<Page> {
  const viewport = first.viewportSize();
  const baseURL = test.info().project.use.baseURL;
  const context = await browser.newContext({ locale: locale ?? "en", ...(viewport === null ? {} : { viewport }), ...(baseURL === undefined ? {} : { baseURL }) });
  return context.newPage();
}

test("a package opened on one phone shows on the other within seconds, without reloading", async ({ page, browser, locale }) => {
  const t = stockMessages(languageOf(locale));
  const name = uniqueName("Milk");
  const food = await seedProduct(name);
  await seedPackage(food, dateIn(30));
  await seedPackage(food, dateIn(31));
  const other = await anotherPerson(browser, page, locale);

  const openDetails = async (screen: Page) => {
    await screen.goto("/stock");
    await screen.getByRole("searchbox", { name: t("search_label") }).fill(name);
    await screen.getByRole("button", { name: t("row_details", { name }) }).click();
    await expect(screen.getByRole("button", { name: t("action_label_open", { name }) })).toHaveCount(2);
  };
  await openDetails(page);
  await openDetails(other);

  await other.getByRole("button", { name: t("action_label_open", { name }) }).first().click();
  await expect(other.getByRole("button", { name: t("action_label_open", { name }) })).toHaveCount(1);
  // Nothing is done on the first phone: the change arrives by itself.
  await expect(page.getByRole("button", { name: t("action_label_open", { name }) })).toHaveCount(1, { timeout: 8000 });
  await expect(page.getByText(t("not_live"))).toHaveCount(0);
  await other.context().close();
});

test("editing the same food on two phones: the second sees the change at once, and saving over it is refused", async ({ page, browser, locale }) => {
  const language = languageOf(locale);
  const c = catalogMessages(language);
  const name = uniqueName("Oats");
  const food = await seedProduct(name, "g");
  const other = await anotherPerson(browser, page, locale);

  const nameBox = (screen: Page) => screen.getByLabel(c("name_label"), { exact: false }).first();
  for (const screen of [page, other]) {
    await screen.goto(`/foods/${food}`);
    await expect(nameBox(screen)).toHaveValue(name);
  }

  // The first person saves a new name.
  await nameBox(page).fill(`${name} organic`);
  await page.getByRole("button", { name: c("save_edit") }).click();
  await expect(page.getByText(c("saved_edit", { name: `${name} organic` }))).toBeVisible();

  // The second person's form says so without a reload, and keeps what is being typed.
  await expect(other.getByText(c("changed_since_opened"))).toBeVisible({ timeout: 8000 });
  await nameBox(other).fill(`${name} wholegrain`);
  await other.getByRole("button", { name: c("save_edit") }).click();
  await expect(other.getByText(c("error_changed_since_read"))).toBeVisible();

  // Reloading shows the first person's version, and editing from there works.
  await other.getByRole("button", { name: c("reload") }).click();
  await expect(nameBox(other)).toHaveValue(`${name} organic`);
  await expect(other.getByText(c("changed_since_opened"))).toHaveCount(0);
  await nameBox(other).fill(`${name} wholegrain`);
  await other.getByRole("button", { name: c("save_edit") }).click();
  await expect(other.getByText(c("saved_edit", { name: `${name} wholegrain` }))).toBeVisible();
  await other.context().close();
});

test("a screen says it is not live while the stream is cut, and catches up when it is back", async ({ page, locale }) => {
  const language = languageOf(locale);
  const t = stockMessages(language);
  const name = uniqueName("Rice");
  const food = await seedProduct(name, "g");

  let cut = true;
  // The browser's own address for the stream: cutting it is what a dropped connection looks like to the page.
  await page.route("**/api/live**", (route) => (cut ? route.abort() : route.continue()));
  await page.goto("/stock");
  await expect(page.getByText(t("not_live"))).toBeVisible({ timeout: 8000 });

  cut = false;
  await expect(page.getByText(t("not_live"))).toHaveCount(0, { timeout: 15_000 });

  // Back on the stream, a change made elsewhere shows by itself.
  await page.getByRole("searchbox", { name: t("search_label") }).fill(name);
  await expect(page.getByRole("button", { name: t("row_details", { name }) })).toHaveCount(0);
  await seedPackage(food, dateIn(10));
  await expect(page.getByRole("button", { name: t("row_details", { name }) })).toBeVisible({ timeout: 8000 });
});
