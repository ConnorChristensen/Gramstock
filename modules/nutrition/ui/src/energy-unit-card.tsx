"use client";
// The "Energy unit" card of the personal settings (L5). Left out while nutrition is off: then no energy is shown at all.
import { useId, useMemo } from "react";
import { EnergyUnit } from "@gramstock/nutrition-contract/records";
import { nutritionMessages, type Locale } from "./messages.ts";
import { SettingsCard, useSettings, useSettingsField } from "./settings-field.tsx";

export function EnergyUnitCard(props: { locale: Locale }) {
  const t = useMemo(() => nutritionMessages(props.locale), [props.locale]);
  const settings = useSettings();
  const field = useSettingsField(t, settings.data, (view) => view.energy_unit, (energy_unit) => ({ energy_unit }));
  const id = useId();
  if (settings.data?.tracking !== true || field.value === undefined) {
    return null;
  }
  return (
    <SettingsCard t={t} title={t("energy_title")} field={field}>
      <div role="radiogroup" aria-label={t("energy_title")} aria-describedby={`${id}-hint`} className="flex w-fit gap-1 rounded-lg bg-muted p-1">
        {EnergyUnit.options.map((unit) => (
          <label key={unit} className="flex h-9 cursor-pointer items-center rounded-md px-4 text-sm font-medium text-muted-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50 max-md:h-11">
            <input type="radio" name={`${id}-unit`} className="sr-only" checked={field.value === unit} onChange={() => { field.pick(unit); }} />
            {unit}
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("energy_hint")}</p>
    </SettingsCard>
  );
}
