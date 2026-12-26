"use client";
// The "Nutrition and targets" card of the personal settings (A4): nutrition on or off, for yourself.
import { useId, useMemo } from "react";
import { nutritionMessages, type Locale } from "./messages.ts";
import { PendingCard, SettingsCard, useSettings, useSettingsField } from "./settings-field.tsx";

export function NutritionCard(props: { locale: Locale }) {
  const t = useMemo(() => nutritionMessages(props.locale), [props.locale]);
  const settings = useSettings();
  const field = useSettingsField(t, settings.data, (view) => view.tracking, (tracking) => ({ tracking }));
  const id = useId();
  if (field.value === undefined) {
    return <PendingCard t={t} title={t("nutrition_title")} failed={settings.isError} retry={() => { void settings.refetch(); }} />;
  }
  return (
    <SettingsCard t={t} title={t("nutrition_title")} field={field}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm font-medium">{t("track_label")}</label>
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("track_hint")}</p>
        </div>
        <input id={id} type="checkbox" role="switch" aria-describedby={`${id}-hint`} className="size-6 shrink-0" checked={field.value} onChange={(event) => { field.pick(event.target.checked); }} />
      </div>
    </SettingsCard>
  );
}
