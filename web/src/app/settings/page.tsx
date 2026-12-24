import { ProductNamesSettings } from "@gramstock/catalog-ui/product-names-settings";
import { SettingsView } from "@gramstock/stock-ui/settings-view";
import { requestLocale } from "../../locale.ts";

// The settings are read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  const locale = await requestLocale();
  return <SettingsView locale={locale} personal={<ProductNamesSettings locale={locale} />} />;
}
