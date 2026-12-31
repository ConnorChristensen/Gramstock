// Signing in (A1) and joining by a one-time link (A2), against a host that is not in development mode and a web app
// built to reach it, so the cookie goes through the same `/api` rewrite as a household's. The five projects run one
// after another: the link printed on the server is for the one organiser they share.
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { z } from "zod";
import { ACCOUNTS_HOST_ENV, ACCOUNTS_WEB_URL } from "../playwright.config.ts";
import { nutritionMessages } from "@gramstock/nutrition-ui/messages";
import { identityMessages, stockMessages, uniqueName } from "./support.ts";

type Language = "en" | "nl" | "en-XA" | "en-XB";

function languageOf(locale: string | undefined): Language {
  return locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
}

const PASSWORD = "test password";

/** `bun run account:link`, as the person who runs the server does. */
function serverLink(): string {
  const printed = execFileSync("bun", ["host/src/account-link.ts"], { cwd: new URL("../..", import.meta.url), env: { ...process.env, ...ACCOUNTS_HOST_ENV }, encoding: "utf8" });
  const link = /\S+\/join\/\S+/u.exec(printed)?.[0];
  if (link === undefined) {
    throw new Error(`no link in: ${printed}`);
  }
  return link;
}

async function signOut(page: Page, language: Language, phone: boolean): Promise<void> {
  const t = identityMessages(language);
  if (phone) {
    await page.getByRole("button", { name: stockMessages(language)("nav_more") }).click();
    await page.getByRole("dialog").getByRole("button", { name: t("sign_out") }).click();
  } else {
    await page.locator("aside").getByRole("button").click();
    await page.getByRole("menuitem", { name: t("sign_out") }).click();
  }
  await expect(page).toHaveURL(/\/sign-in$/u);
}

test("the organiser invites someone, who joins, signs out and signs in again", async ({ page, browser, locale }, info) => {
  const language = languageOf(locale);
  const t = identityMessages(language);
  const phone = info.project.name.endsWith("phone");

  // Without a session every page leads to signing in.
  await page.goto("/stock");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fstock$/u);
  await expect(page.getByRole("heading", { name: t("sign_in_title") })).toBeVisible();

  // The organiser: the first project joins with the server's link, the later ones choose a new password with it.
  await page.goto(serverLink());
  await expect(page.locator("input[type=password]")).toBeVisible();
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/today$/u);

  // The pages rendered on the server ask the host as the person too.
  const food = uniqueName("Rice");
  const made = await page.request.post("/api/catalog/foods", { data: { kind: "product", id: crypto.randomUUID().replace(/^(.{14})4/u, "$17"), name: food, measure: "g", package_size: 500 } });
  expect(made.status()).toBe(200);
  expect(await (await page.request.get("/stock")).text()).toContain(food);

  // The organiser turns nutrition on for themselves, and sees it on.
  const { updated_at } = z.object({ updated_at: z.string().nullable() }).parse(await (await page.request.get("/api/nutrition/settings")).json());
  expect((await page.request.put("/api/nutrition/settings", { data: { tracking: true, expected_updated_at: updated_at } })).status()).toBe(200);
  const nutritionSwitch = async () => {
    await page.goto("/settings?tab=personal");
    return page.getByRole("form", { name: nutritionMessages(language)("nutrition_title") }).getByRole("switch");
  };
  await expect(await nutritionSwitch()).toBeChecked();

  await page.goto("/settings");
  const members = page.getByRole("region", { name: t("members_title") });
  await members.getByRole("button", { name: t("invite_someone") }).click();
  const address = members.getByRole("textbox", { name: t("link_unused") });
  await expect(address).toHaveValue(/\/join\/[0-9a-f]{64}$/u);
  const invite = new URL(await address.inputValue()).pathname;
  await signOut(page, language, phone);
  // Signed out, the page signed in to a moment ago shows nothing again.
  await page.goBack();
  await expect(page).toHaveURL(/\/sign-in/u);

  // Someone else, at another name of the same web app, which the host learns from the rewrite.
  const elsewhere = await browser.newContext({ baseURL: ACCOUNTS_WEB_URL.replace("127.0.0.1", "localhost"), viewport: page.viewportSize(), ...(locale === undefined ? {} : { locale }) });
  const theirs = await elsewhere.newPage();
  const name = uniqueName("Sam");
  await theirs.goto(invite);
  await theirs.getByRole("textbox", { name: t("username_label") }).fill(name);
  await theirs.locator("input[type=password]").fill(PASSWORD);
  await theirs.locator("form button[type=submit]").click();
  await expect(theirs).toHaveURL(/\/today$/u);
  // The live connection goes through with the cookie.
  expect(await theirs.evaluate(() => new Promise<string>((resolve) => {
    const stream = new EventSource("/api/live");
    stream.addEventListener("ready", () => { stream.close(); resolve("ready"); });
    stream.addEventListener("error", () => { stream.close(); resolve("refused"); });
  }))).toBe("ready");

  // A member can't invite.
  await theirs.goto("/settings");
  await expect(theirs.getByRole("region", { name: t("members_title") }).getByText(t("you", { name }))).toBeVisible();
  await expect(theirs.getByRole("button", { name: t("invite_someone") })).toHaveCount(0);

  await signOut(theirs, language, phone);
  await theirs.goto("/plan");
  await expect(theirs).toHaveURL(/\/sign-in\?next=%2Fplan$/u);
  await theirs.getByRole("textbox", { name: t("username_label") }).fill(name);
  await theirs.locator("input[type=password]").fill("not the password");
  await theirs.locator("form button[type=submit]").click();
  await expect(theirs.getByText(t("check_both"))).toBeVisible();
  await theirs.locator("input[type=password]").fill(PASSWORD);
  await theirs.locator("form button[type=submit]").click();
  await expect(theirs).toHaveURL(/\/plan$/u);

  // A session that ends while a page is open leads back to signing in by itself: the live connection ends with it.
  await expect(theirs.locator("h1")).toBeVisible();
  await theirs.request.post("/api/auth/sign-out");
  await expect(theirs).toHaveURL(/\/sign-in\?next=%2Fplan$/u, { timeout: 15_000 });
  await elsewhere.close();

  // A4: in the browser the organiser just signed out of, the other person has their own settings, with nutrition off.
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: t("username_label") }).fill(name);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await expect(page).toHaveURL(/\/today$/u);
  await expect(await nutritionSwitch()).not.toBeChecked();
});
