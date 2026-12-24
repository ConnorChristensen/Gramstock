"use client";
// The "Members" card of the household settings (A2, A5): everyone in the household, and for an organiser adding
// someone without a login, renaming and removing. Inviting someone with a login comes with sign-in. A person's colour
// is theirs to change (A11), so it is not in their menu.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, UserPlus } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { PersonRecord } from "@gramstock/identity-contract/records";
import { newId, PersonId } from "@gramstock/shared/ids";
import { Button } from "@gramstock/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@gramstock/ui/components/dropdown-menu";
import { Input } from "@gramstock/ui/components/input";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { useIdentityApi } from "./api.tsx";
import { cardClass, Failure, PendingCard } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { identityMessages, type IdentityMessages, type Locale } from "./messages.ts";

/** What is being asked in a dialog. The person is as they were when it opened, which a save is checked against. */
type Asking = { readonly kind: "add"; readonly id: PersonId } | { readonly kind: "rename" | "remove"; readonly person: PersonRecord };

/** `detail` is another module's line about a person, under their row. */
export function MembersCard(props: { locale: Locale; detail?: (personId: PersonId, name: string) => ReactNode }) {
  const t = useMemo(() => identityMessages(props.locale), [props.locale]);
  const api = useIdentityApi();
  const people = useQuery(api.identity.listPeople.queryOptions({ input: {} }));
  const me = useQuery(api.identity.getMe.queryOptions());
  const [asking, setAsking] = useState<Asking | null>(null);
  if (people.data === undefined || me.data === undefined) {
    return <PendingCard t={t} title={t("members_title")} failed={people.isError || me.isError} retry={() => { void people.refetch(); void me.refetch(); }} />;
  }
  const self = me.data.id;
  const organiser = me.data.role === "owner";
  return (
    <section className={cardClass} aria-label={t("members_title")}>
      <h2 className="font-semibold">{t("members_title")}</h2>
      <ul className="flex flex-col divide-y rounded-lg border">
        {people.data.map((person) => (
          <li key={person.id}>
            <div className="flex min-h-14 items-center gap-3 px-3">
              <PersonMark name={person.display_name} colour={person.colour} />
              <span className="min-w-0 flex-1 truncate font-medium">
                {person.id === self ? t("you", { name: person.display_name }) : <bdi>{person.display_name}</bdi>}
              </span>
              <span className="text-sm text-muted-foreground">{t(person.role === "owner" ? "role_owner" : "role_member")}</span>
              {organiser ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("person_actions", { name: person.display_name })}>
                      <Ellipsis aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-auto">
                    <DropdownMenuItem className="min-h-11 px-3" onSelect={() => { setAsking({ kind: "rename", person }); }}>{t("rename")}</DropdownMenuItem>
                    {person.id === self ? null : (
                      <DropdownMenuItem className="min-h-11 px-3" variant="destructive" onSelect={() => { setAsking({ kind: "remove", person }); }}>{t("remove")}</DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
            {props.detail?.(person.id, person.display_name)}
          </li>
        ))}
      </ul>
      {organiser ? (
        <>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { setAsking({ kind: "add", id: newId(PersonId) }); }}>
            <UserPlus aria-hidden="true" />
            {t("add_without_login")}
          </Button>
          <p className="text-sm text-muted-foreground">{t("add_hint")}</p>
        </>
      ) : null}
      {asking === null ? null : <Question t={t} asking={asking} close={() => { setAsking(null); }} />}
    </section>
  );
}

function Question({ t, asking, close }: { t: IdentityMessages; asking: Asking; close: () => void }) {
  const api = useIdentityApi();
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string | null>(null);
  const settled = {
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: api.identity.key() });
      close();
    },
    onError: async (error: unknown) => {
      setFailure(errorMessage(t, error));
      await queryClient.invalidateQueries({ queryKey: api.identity.key() });
    },
  };
  const add = useMutation(api.identity.addPerson.mutationOptions(settled));
  const rename = useMutation(api.identity.updatePerson.mutationOptions(settled));
  const remove = useMutation(api.identity.archivePerson.mutationOptions(settled));
  const busy = add.isPending || rename.isPending || remove.isPending;
  const dialog = (children: ReactNode) => (
    <Dialog open onOpenChange={(open) => { if (!open) { close(); } }}>
      <DialogContent closeLabel={t("close")} {...(asking.kind === "remove" ? {} : { "aria-describedby": undefined })}>{children}</DialogContent>
    </Dialog>
  );
  if (asking.kind === "remove") {
    const { person } = asking;
    return dialog(
      <>
        <DialogHeader>
          <DialogTitle>{t("remove_title", { name: person.display_name })}</DialogTitle>
          <DialogDescription>{t("remove_description")}</DialogDescription>
        </DialogHeader>
        {failure === null ? null : <Failure>{failure}</Failure>}
        <DialogFooter>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={close}>{t("cancel")}</Button>
          <Button type="button" variant="destructive" className="h-11 px-4" disabled={busy} onClick={() => { remove.mutate({ id: person.id }); }}>{t("remove")}</Button>
        </DialogFooter>
      </>,
    );
  }
  return dialog(
    <NameForm
      t={t}
      title={asking.kind === "add" ? t("add_without_login") : t("rename_title", { name: asking.person.display_name })}
      action={t(asking.kind === "add" ? "add" : "save")}
      initial={asking.kind === "add" ? "" : asking.person.display_name}
      busy={busy}
      failure={failure}
      cancel={close}
      submit={(name) => {
        setFailure(null);
        if (asking.kind === "add") {
          add.mutate({ id: asking.id, display_name: name });
        } else {
          const { id, colour, updated_at } = asking.person;
          rename.mutate({ id, display_name: name, colour, expected_updated_at: updated_at });
        }
      }}
    />,
  );
}

function NameForm(props: { t: IdentityMessages; title: string; action: string; initial: string; busy: boolean; failure: string | null; cancel: () => void; submit: (name: string) => void }) {
  const { t } = props;
  const id = useId();
  const [name, setName] = useState(props.initial);
  const [tried, setTried] = useState(false);
  const missing = name.trim() === "";
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!missing) {
          props.submit(name);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{props.title}</DialogTitle>
        </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">{t("name_label")}</label>
        <Input id={id} dir="auto" autoComplete="off" className="max-md:h-11" maxLength={40} aria-invalid={tried && missing} value={name} onChange={(event) => { setName(event.target.value); }} />
        {tried && missing ? <p role="alert" className="text-sm text-destructive">{t("name_missing")}</p> : null}
      </div>
      {props.failure === null ? null : <Failure>{props.failure}</Failure>}
      <DialogFooter>
        <Button type="button" variant="outline" className="h-11 px-4" onClick={props.cancel}>{t("cancel")}</Button>
        <Button type="submit" className="h-11 px-4" disabled={props.busy}>{props.action}</Button>
      </DialogFooter>
    </form>
  );
}
