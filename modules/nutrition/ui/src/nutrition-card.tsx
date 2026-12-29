"use client";
// The "Nutrition and targets" card of the personal settings (A4, I1): nutrition on or off, and, once it is on, your
// targets and how close counts. One Save keeps all of it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { SettingsView, TargetsView } from "@gramstock/nutrition-contract/inputs";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useNutritionApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { nutritionMessages, type Locale, type NutritionMessages } from "./messages.ts";
import { cardClass, PendingCard, useSettings } from "./settings-field.tsx";
import { checkTargets, TargetFields, type TypedTargets } from "./target-fields.tsx";

/** A checkbox drawn as a switch: a track with a knob that sits at its end when on, on the other side right to left. */
const SWITCH =
  "relative h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-input outline-none transition-colors before:absolute before:start-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-background before:shadow-sm before:transition-transform checked:bg-primary checked:before:translate-x-4 focus-visible:ring-3 focus-visible:ring-ring/50 rtl:checked:before:-translate-x-4";

/** What the card was when the person first changed something, to say when it changed elsewhere since. */
function versionOf(settings: SettingsView, targets: TargetsView | undefined): string {
  return JSON.stringify([settings.tracking, targets === undefined ? null : [targets.targets, targets.limits, targets.on_target_percent, targets.close_percent]]);
}

export function NutritionCard(props: { locale: Locale }) {
  const t = useMemo(() => nutritionMessages(props.locale), [props.locale]);
  const api = useNutritionApi();
  const settings = useSettings();
  const tracking = settings.data?.tracking === true;
  const me = useQuery({ ...api.identity.getMe.queryOptions(), enabled: tracking });
  const targets = useQuery({ ...api.nutrition.getTargets.queryOptions({ input: { person_id: me.data?.id ?? "", on: null } }), enabled: tracking && me.data !== undefined });
  if (settings.data === undefined) {
    return <PendingCard t={t} title={t("nutrition_title")} failed={settings.isError} retry={() => { void settings.refetch(); }} />;
  }
  return (
    <Card
      t={t}
      locale={props.locale}
      settings={settings.data}
      targets={tracking ? targets.data : undefined}
      failed={tracking && (me.isError || targets.isError)}
      retry={() => { void me.refetch(); void targets.refetch(); }}
    />
  );
}

function Card(props: { t: NutritionMessages; locale: string; settings: SettingsView; targets: TargetsView | undefined; failed: boolean; retry: () => void }) {
  const { t, locale, settings, targets } = props;
  const api = useNutritionApi();
  const queryClient = useQueryClient();
  const id = useId();
  const [picked, setPicked] = useState<boolean | null>(null);
  const [typed, setTyped] = useState<TypedTargets>({});
  const [from, setFrom] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const tracking = picked ?? settings.tracking;
  const shown = settings.tracking && tracking;
  const checked = shown && targets !== undefined ? checkTargets(typed, targets, settings.energy_unit, locale) : null;

  const change = () => {
    setFrom((before) => before ?? versionOf(settings, targets));
    setSaved(false);
  };
  const forget = () => {
    setPicked(null);
    setTyped({});
    setFrom(null);
    setFailure(null);
  };

  const save = useMutation({
    mutationFn: async () => {
      let version = settings.updated_at;
      if (tracking !== settings.tracking) {
        version = (await api.nutrition.updateSettings.call({ tracking, expected_updated_at: version })).updated_at;
      }
      if (checked?.input !== undefined && checked.input !== null) {
        await api.nutrition.setTargets.call({ ...checked.input, expected_updated_at: version });
      }
    },
    onSuccess: async () => {
      setFailure(null);
      setSaved(true);
      // Everything that shows nutrition, the food form included, shows or hides it at once.
      await queryClient.invalidateQueries();
      setPicked(null);
      setTyped({});
      setFrom(null);
    },
    onError: async (error) => {
      setSaved(false);
      setFailure(errorMessage(t, error));
      await queryClient.invalidateQueries({ queryKey: api.nutrition.key() });
    },
  });
  const changedElsewhere = from !== null && from !== versionOf(settings, targets) && !save.isPending;

  return (
    <form
      className={cardClass}
      aria-label={t("nutrition_title")}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        save.mutate();
      }}
    >
      <h2 className="font-semibold">{t("nutrition_title")}</h2>
      {changedElsewhere ? (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p>{t("changed_since_opened")}</p>
              <div>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={forget}>{t("reload")}</Button>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm font-medium">{t("track_label")}</label>
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("track_hint")}</p>
        </div>
        <input id={id} type="checkbox" role="switch" aria-describedby={`${id}-hint`} className={SWITCH} checked={tracking} onChange={(event) => { change(); setPicked(event.target.checked); }} />
      </div>
      {!shown ? null : targets !== undefined && checked !== null ? (
        <TargetFields t={t} locale={locale} unit={settings.energy_unit} guideline={targets.guideline} checked={checked} type={(field, text) => { change(); setTyped((before) => ({ ...before, [field]: text })); }} />
      ) : props.failed ? (
        <div className="flex flex-col items-start gap-2 border-t pt-3">
          <Alert variant="destructive">
            <AlertDescription>{t("load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={props.retry}>{t("retry")}</Button>
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-end gap-3">
        <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
          {saved ? (
            <>
              <Check className="size-4" aria-hidden="true" />
              {t("saved")}
            </>
          ) : null}
        </span>
        <Button type="submit" variant="outline" className="h-11 px-4" disabled={save.isPending || checked?.bad === true}>{t(save.isPending ? "saving" : "save")}</Button>
      </div>
    </form>
  );
}
