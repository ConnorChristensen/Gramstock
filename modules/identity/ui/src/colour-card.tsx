"use client";
// The "Your colour" card of the personal settings (A11): the colour behind your initial.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { PERSON_COLOURS, type PersonColour } from "@gramstock/shared/person-colour";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { useIdentityApi } from "./api.tsx";
import { cardClass, ChangedSinceOpened, Failure, PendingCard, SaveLine } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { identityMessages, type Locale } from "./messages.ts";

export function ColourCard(props: { locale: Locale }) {
  const t = useMemo(() => identityMessages(props.locale), [props.locale]);
  const api = useIdentityApi();
  const queryClient = useQueryClient();
  const id = useId();
  const me = useQuery(api.identity.getMe.queryOptions());
  // You as you were when the card opened: saving is checked against this version (ERD rule 6.12).
  const [opened, setOpened] = useState<typeof me.data>(undefined);
  if (opened === undefined && me.data !== undefined) {
    setOpened(me.data);
  }
  const [choice, setChoice] = useState<PersonColour | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useMutation(
    api.identity.updatePerson.mutationOptions({
      onSuccess: async (result) => {
        setOpened(result);
        setChoice(null);
        setFailure(null);
        setSaved(true);
        await queryClient.invalidateQueries({ queryKey: api.identity.key() });
      },
      onError: (error) => {
        setSaved(false);
        setFailure(errorMessage(t, error));
      },
    }),
  );
  if (me.data === undefined || opened === undefined) {
    return <PendingCard t={t} title={t("colour_title")} failed={me.isError} retry={() => { void me.refetch(); }} />;
  }
  const chosen = choice ?? opened.colour;
  return (
    <form
      className={cardClass}
      aria-label={t("colour_title")}
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(false);
        save.mutate({ id: opened.id, display_name: opened.display_name, colour: chosen, expected_updated_at: opened.updated_at });
      }}
    >
      <h2 id={`${id}-title`} className="font-semibold">{t("colour_title")}</h2>
      {me.data.updated_at === opened.updated_at ? null : <ChangedSinceOpened t={t} reload={() => { setOpened(me.data); setChoice(null); setFailure(null); }} />}
      <div role="radiogroup" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`} className="flex flex-wrap gap-2">
        {PERSON_COLOURS.map((colour) => (
          <label key={colour} className="flex size-11 cursor-pointer items-center justify-center rounded-full border-2 border-transparent has-checked:border-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
            <input type="radio" name={`${id}-colour`} className="sr-only" checked={chosen === colour} aria-label={t(`colour_${colour}`)} onChange={() => { setChoice(colour); setSaved(false); }} />
            <PersonMark name={opened.display_name} colour={colour} />
          </label>
        ))}
      </div>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("colour_hint")}</p>
      {failure === null ? null : <Failure>{failure}</Failure>}
      <SaveLine t={t} saved={saved} saving={save.isPending} disabled={false} />
    </form>
  );
}
