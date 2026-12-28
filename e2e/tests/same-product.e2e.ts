// The same product twice (B15): the form says so while it is typed and keeps Save off; another size saves.
import { expect, test } from "@playwright/test";
import { catalogMessages, seedProduct, uniqueName } from "./support.ts";

test("a product there is already can't be saved again, and another size can (B15)", async ({ page, locale }) => {
  const language = locale === "nl" || locale === "en-XA" || locale === "en-XB" ? locale : "en";
  const c = catalogMessages(language);
  const name = uniqueName("Bar");
  const id = await seedProduct(name);

  await page.goto("/foods/new");
  await page.getByLabel(new RegExp(`^${c("name_label")}`)).fill(name);
  await page.getByRole("radio", { name: c("measure_ml") }).check();
  const size = page.getByLabel(new RegExp(`^${c("size_label", { unit: c("unit_ml") })}`));
  await size.fill("1000");

  await expect(page.getByText(c("same_title"), { exact: true })).toBeVisible();
  await expect(page.locator(`a[href="/foods/${id}"]`)).toBeVisible();
  const save = page.getByRole("button", { name: c("save_create") });
  await expect(save).toBeDisabled();

  await size.fill("500");
  await expect(page.getByText(c("same_title"), { exact: true })).toHaveCount(0);
  await save.click();
  await expect(page.getByText(c("saved_create", { name }))).toBeVisible();
});
