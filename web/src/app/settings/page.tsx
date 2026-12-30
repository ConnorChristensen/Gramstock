import { AiSettingsCard } from "@gramstock/ai-ui/settings-card";
import { FoodData } from "@gramstock/catalog-ui/food-data";
import { ProductNamesSettings } from "@gramstock/catalog-ui/product-names-settings";
import { ColourCard } from "@gramstock/identity-ui/colour-card";
import { HouseholdCard } from "@gramstock/identity-ui/household-card";
import { EnergyUnitCard } from "@gramstock/nutrition-ui/energy-unit-card";
import { NutritionCard } from "@gramstock/nutrition-ui/nutrition-card";
import { SlotSharesCard } from "@gramstock/planner-ui/slot-shares-card";
import { SlotsCard } from "@gramstock/planner-ui/slots-card";
import { WeekStartCard } from "@gramstock/planner-ui/week-start-card";
import { SettingsView } from "@gramstock/stock-ui/settings-view";
import { requestLocale } from "../../locale.ts";
import { Members } from "./members.tsx";

// The settings are read in the browser, so the page itself has nothing to fetch.
export const dynamic = "force-dynamic";

/** `?tab=personal` opens on your own settings. */
export default async function Page(props: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await props.searchParams;
  const locale = await requestLocale();
  return (
    <SettingsView
      locale={locale}
      open={typeof tab === "string" ? tab : undefined}
      household={
        <>
          <HouseholdCard locale={locale} />
          <Members locale={locale} />
          <SlotsCard locale={locale} />
          <WeekStartCard locale={locale} />
          <AiSettingsCard locale={locale} />
        </>
      }
      personal={
        <>
          <ColourCard locale={locale} />
          <ProductNamesSettings locale={locale} />
          <NutritionCard locale={locale} />
          <SlotSharesCard locale={locale} />
          <EnergyUnitCard locale={locale} />
          <FoodData locale={locale} />
        </>
      }
    />
  );
}
