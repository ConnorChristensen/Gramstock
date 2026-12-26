"use client";
// The "Nutrition and targets" card of the personal settings (A4): nutrition on or off, for yourself.
import { useId, useMemo } from "react";
import { nutritionMessages, type Locale } from "./messages.ts";
import { PendingCard, SettingsCard, useSettings, useSettingsField } from "./settings-field.tsx";

/** A checkbox drawn as a switch: a track with a knob that sits at its end when on, on the other side right to left. */
const SWITCH =
  "relative h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-input outline-none transition-colors before:absolute before:start-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-background before:shadow-sm before:transition-transform checked:bg-primary checked:before:translate-x-4 focus-visible:ring-3 focus-visible:ring-ring/50 rtl:checked:before:-translate-x-4";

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
        <input id={id} type="checkbox" role="switch" aria-describedby={`${id}-hint`} className={SWITCH} checked={field.value} onChange={(event) => { field.pick(event.target.checked); }} />
      </div>
    </SettingsCard>
  );
}
