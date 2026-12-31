"use client";
// The "Members" card of the household settings (A2, A5): everyone in the household, and for an organiser inviting
// someone, adding someone without a login, renaming and removing, and the links not used yet. A link's address is told
// only when it is made, so it can be copied in that visit; later there is "New link". A person's colour is theirs to
// change (A11), so it is not in their menu.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, Link2, UserPlus, UserRoundPlus } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { InvitePurpose, InviteView, NewInvite, PersonRecord } from "@gramstock/identity-contract/records";
import { InviteId, newId, PersonId } from "@gramstock/shared/ids";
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
  const links = useLinks(t, me.data?.role === "owner");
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
                      <DropdownMenuItem className="min-h-11 px-3" onSelect={() => { links.make(person.user_id === null ? "join" : "new_password", person.id); }}>
                        {t(person.user_id === null ? "invite_to_sign_in" : "new_password_link")}
                      </DropdownMenuItem>
                    )}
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
        {links.invites.map((invite) => (
          <InviteRow key={invite.id} t={t} invite={invite} name={people.data.find((person) => person.id === invite.for_person_id)?.display_name ?? null} links={links} />
        ))}
      </ul>
      {links.failure === null ? null : <Failure>{links.failure}</Failure>}
      {organiser ? (
        <>
          <Button type="button" variant="outline" className="h-11 w-fit px-4" disabled={links.busy} onClick={() => { links.make("join", null); }}>
            <UserRoundPlus aria-hidden="true" />
            {t("invite_someone")}
          </Button>
          <p className="text-sm text-muted-foreground">{t("invite_hint")}</p>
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

interface Links {
  /** The links not used yet. */
  readonly invites: readonly InviteView[];
  /** The address of a link made while this card was open. */
  readonly address: (invite: InviteView) => string | null;
  readonly busy: boolean;
  readonly failure: string | null;
  /** With `id`, replaces that link. */
  readonly make: (purpose: InvitePurpose, for_person_id: PersonId | null, id?: InviteId) => void;
  readonly withdraw: (id: InviteId) => void;
}

function useLinks(t: IdentityMessages, organiser: boolean): Links {
  const api = useIdentityApi();
  const queryClient = useQueryClient();
  const list = useQuery(api.identity.listInvites.queryOptions({ enabled: organiser }));
  const [made, setMade] = useState<readonly NewInvite[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const settled = async () => {
    await queryClient.invalidateQueries({ queryKey: api.identity.key() });
  };
  const failed = async (error: unknown) => {
    setFailure(errorMessage(t, error));
    await settled();
  };
  const create = useMutation(
    api.identity.createInvite.mutationOptions({
      onSuccess: async (after) => {
        setMade((before) => [...before.filter((each) => each.invite.id !== after.invite.id), after]);
        await settled();
      },
      onError: failed,
    }),
  );
  const end = useMutation(api.identity.withdrawInvite.mutationOptions({ onSuccess: settled, onError: failed }));
  return {
    invites: organiser ? (list.data ?? []) : [],
    address: (invite) => {
      // Another organiser may have replaced it since, which the expiry tells.
      const found = made.find((each) => each.invite.id === invite.id && each.invite.expires_at === invite.expires_at);
      return found === undefined ? null : `${window.location.origin}/join/${found.token}`;
    },
    busy: create.isPending || end.isPending,
    failure,
    make: (purpose, for_person_id, id) => {
      setFailure(null);
      create.mutate({ id: id ?? newId(InviteId), purpose, for_person_id });
    },
    withdraw: (id) => {
      setFailure(null);
      end.mutate({ id });
    },
  };
}

/** The clipboard is there only over HTTPS or on this computer; elsewhere the box's text is selected and copied. */
async function copy(text: string, box: HTMLInputElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    box?.select();
    try {
      // oxlint-disable-next-line typescript/no-deprecated -- deprecated, but the only way to copy on a plain http address
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

function InviteRow({ t, invite, name, links }: { t: IdentityMessages; invite: InviteView; name: string | null; links: Links }) {
  const box = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const address = links.address(invite);
  let title = t("link_unused");
  if (name !== null) {
    title = t(invite.purpose === "join" ? "link_unused_for" : "link_password_for", { name });
  }
  return (
    <li className="flex min-h-14 flex-wrap items-center gap-3 px-3 py-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted">
        <Link2 className="size-4" aria-hidden="true" />
      </span>
      <span className="flex min-w-40 flex-1 flex-col gap-1">
        <span className="font-medium">{title}</span>
        {address === null ? null : <input ref={box} readOnly dir="ltr" aria-label={title} className="w-full min-w-0 bg-transparent text-sm text-muted-foreground" value={address} onFocus={(event) => { event.target.select(); }} />}
      </span>
      {address === null ? null : (
        <Button type="button" variant="outline" className="h-11 px-4" onClick={() => { void copy(address, box.current).then((done) => { setCopied(done ? address : null); }); }}>
          {t(copied === address ? "link_copied" : "copy_link")}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("link_actions", { title })}>
            <Ellipsis aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem className="min-h-11 px-3" onSelect={() => { links.make(invite.purpose, invite.for_person_id, invite.id); }}>{t("link_new")}</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11 px-3" variant="destructive" onSelect={() => { links.withdraw(invite.id); }}>{t("link_withdraw")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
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
      hint={asking.kind === "rename" && asking.person.user_id !== null ? t("rename_sign_in_hint") : null}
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

function NameForm(props: { t: IdentityMessages; title: string; action: string; initial: string; hint: string | null; busy: boolean; failure: string | null; cancel: () => void; submit: (name: string) => void }) {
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
        {props.hint === null ? null : <p className="text-sm text-muted-foreground">{props.hint}</p>}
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
