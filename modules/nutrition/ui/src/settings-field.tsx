"use client";
// What the two cards share. Each changes one field of the person's settings, so each watches its own field: if that one
// changed elsewhere after the person picked, it says so; a save of the other card is no conflict.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { SettingsView, UpdateSettingsInput } from "@gramstock/nutrition-contract/inputs";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useNutritionApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import type { NutritionMessages } from "./messages.ts";

export const cardClass = "flex flex-col gap-3 rounded-xl border p-4";

export function useSettings() {
  const api = useNutritionApi();
  return useQuery(api.nutrition.getSettings.queryOptions());
}

export function useSettingsField<Value>(t: NutritionMessages, settings: SettingsView | undefined, read: (view: SettingsView) => Value, change: (value: Value) => Omit<UpdateSettingsInput, "expected_updated_at">) {
  const api = useNutritionApi();
  const queryClient = useQueryClient();
  // What the person picked, and what the field was when they did.
  const [picked, setPicked] = useState<{ value: Value; from: Value } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.nutrition.updateSettings.mutationOptions({
      onSuccess: async () => {
        setFailure(null);
        setSaved(true);
        // Everything that shows nutrition, the food form included, shows or hides it at once.
        await queryClient.invalidateQueries();
        setPicked(null);
      },
      onError: async (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
        await queryClient.invalidateQueries({ queryKey: api.nutrition.key() });
      },
    }),
  );
  const current = settings === undefined ? undefined : read(settings);
  return {
    value: picked?.value ?? current,
    changedElsewhere: picked !== null && current !== undefined && current !== picked.from && current !== picked.value && !save.isPending,
    failure,
    saved,
    saving: save.isPending,
    pick: (value: Value) => {
      if (current !== undefined) {
        setPicked({ value, from: current });
        setSaved(false);
      }
    },
    reload: () => {
      setPicked(null);
      setFailure(null);
    },
    submit: () => {
      setSaved(false);
      if (settings !== undefined && picked !== null) {
        save.mutate({ ...change(picked.value), expected_updated_at: settings.updated_at });
      }
    },
  };
}

/** The card before there is anything to show: loading, or a read that never succeeded. */
export function PendingCard({ t, title, failed, retry }: { t: NutritionMessages; title: string; failed: boolean; retry: () => void }) {
  return (
    <section className={cardClass}>
      <h2 className="font-semibold">{title}</h2>
      {failed ? (
        <>
          <Alert variant="destructive">
            <AlertDescription>{t("load_failed")}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={retry}>{t("retry")}</Button>
        </>
      ) : (
        <div role="status">
          <span className="sr-only">{t("loading")}</span>
          <Skeleton className="h-24 w-full" />
        </div>
      )}
    </section>
  );
}

export function SettingsCard(props: { t: NutritionMessages; title: string; field: Pick<ReturnType<typeof useSettingsField>, "changedElsewhere" | "failure" | "saved" | "saving" | "reload" | "submit">; children: ReactNode }) {
  const { t, field } = props;
  return (
    <form
      className={cardClass}
      aria-label={props.title}
      onSubmit={(event) => {
        event.preventDefault();
        field.submit();
      }}
    >
      <h2 className="font-semibold">{props.title}</h2>
      {field.changedElsewhere ? (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p>{t("changed_since_opened")}</p>
              <div>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={field.reload}>{t("reload")}</Button>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      {props.children}
      {field.failure === null ? null : (
        <Alert variant="destructive">
          <AlertDescription>{field.failure}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-end gap-3">
        <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
          {field.saved ? (
            <>
              <Check className="size-4" aria-hidden="true" />
              {t("saved")}
            </>
          ) : null}
        </span>
        <Button type="submit" variant="outline" className="h-11 px-4" disabled={field.saving}>{t(field.saving ? "saving" : "save")}</Button>
      </div>
    </form>
  );
}
