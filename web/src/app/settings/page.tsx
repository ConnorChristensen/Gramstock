import { ProductNamesSettings } from "@gramstock/catalog-ui/product-names-settings";
import { ColourCard } from "@gramstock/identity-ui/colour-card";
import { HouseholdCard } from "@gramstock/identity-ui/household-card";
import { MembersCard } from "@gramstock/identity-ui/members-card";
import { SettingsView } from "@gramstock/stock-ui/settings-view";
import { requestLocale } from "../../locale.ts";

// The settings are read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

export default async function Page() {
  const locale = await requestLocale();
  return (
    <SettingsView
      locale={locale}
      household={
        <>
          <HouseholdCard locale={locale} />
          <MembersCard locale={locale} />
        </>
      }
      personal={
        <>
          <ColourCard locale={locale} />
          <ProductNamesSettings locale={locale} />
        </>
      }
    />
  );
}
