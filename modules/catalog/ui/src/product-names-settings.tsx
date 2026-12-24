"use client";
// The "Product names" card of the personal settings (B19): the pattern products are shown with, and an example of it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { formatAmount } from "@gramstock/shared/format-amount";
import { formatProductName } from "@gramstock/shared/product-name";
import { Alert, AlertDescription } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { Input } from "@gramstock/ui/components/input";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useCatalogApi } from "./api.tsx";
import { errorMessage } from "./errors.ts";
import { catalogMessages, type Locale } from "./messages.ts";
import { RequiredMark } from "./required-mark.tsx";

/** The design's made-up product, to show what a pattern looks like. */
const EXAMPLE_BRAND = "Cacao Lane";
const EXAMPLE_GRAMS = 100;
const PLACEHOLDERS = /(\{name\}|\{amount\}|\{brand\})/u;

export function ProductNamesSettings(props: { locale: Locale }) {
  const { locale } = props;
  const t = useMemo(() => catalogMessages(locale), [locale]);
  const api = useCatalogApi();
  const queryClient = useQueryClient();
  const id = useId();
  const settings = useQuery(api.catalog.personSettings.queryOptions());
  // The settings as they were when the card opened: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof settings.data>(undefined);
  if (opened === undefined && settings.data !== undefined) {
    setOpened(settings.data);
  }
  const [typed, setTyped] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.catalog.updatePersonSettings.mutationOptions({
      onSuccess: async (result) => {
        setOpened(result);
        setTyped(null);
        setFailure(null);
        setSaved(true);
        await queryClient.invalidateQueries({ queryKey: api.catalog.personSettings.key() });
      },
      onError: (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
      },
    }),
  );
  const card = "flex flex-col gap-3 rounded-xl border p-4";
  const title = <h2 className="font-semibold">{t("names_title")}</h2>;
  if (settings.data === undefined || opened === undefined) {
    return (
      <section className={card}>
        {title}
        {settings.isError ? (
          <>
            <Alert variant="destructive">
              <AlertDescription>{t("names_failed")}</AlertDescription>
            </Alert>
            <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void settings.refetch(); }}>{t("retry")}</Button>
          </>
        ) : (
          <div role="status">
            <span className="sr-only">{t("names_loading")}</span>
            <Skeleton className="h-24 w-full" />
          </div>
        )}
      </section>
    );
  }
  const pattern = typed ?? opened.product_name_format;
  const valid = pattern.includes("{name}");
  const example = formatProductName(pattern, { name: t("names_example_name"), amount: formatAmount(EXAMPLE_GRAMS, "g", locale), brand: EXAMPLE_BRAND });
  return (
    <form
      className={card}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) {
          return;
        }
        setSaved(false);
        save.mutate({ expected_updated_at: opened.updated_at, product_name_format: pattern });
      }}
    >
      {title}
      {settings.data.updated_at === opened.updated_at ? null : (
        <Alert>
          <AlertDescription>
            <div className="flex flex-col gap-2">
              <p>{t("names_changed_since_opened")}</p>
              <div>
                <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { setOpened(settings.data); setTyped(null); setFailure(null); }}>{t("reload")}</Button>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      )}
      <p className="text-xs text-muted-foreground">{t("names_required")}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {t("names_label")}
          <RequiredMark />
        </label>
        <Input id={id} dir="auto" className="max-md:h-11" maxLength={200} aria-required="true" aria-invalid={!valid} aria-describedby={`${id}-hint`} value={pattern} onChange={(event) => { setTyped(event.target.value); setSaved(false); }} />
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {t("names_hint").split(PLACEHOLDERS).map((part, index) => (index % 2 === 1 ? <code key={index} dir="ltr">{part}</code> : part))}
        </p>
        {valid ? (
          <p className="text-sm text-muted-foreground">
            {t("names_example")} <bdi className="font-medium text-foreground">{example}</bdi>
          </p>
        ) : (
          <p role="alert" className="text-sm text-destructive">{t("names_missing_name")}</p>
        )}
      </div>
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
              {t("names_saved")}
            </>
          ) : null}
        </span>
        <Button type="submit" variant="outline" className="h-11 px-4" disabled={save.isPending || !valid}>{t(save.isPending ? "names_saving" : "names_save")}</Button>
      </div>
    </form>
  );
}
