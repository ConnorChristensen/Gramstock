"use client";
// Who is signed in, and signing out: at the foot of the side bar, and in the phone's More sheet.
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronsUpDown } from "lucide-react";
import { useAuthApi, useIdentityApi } from "@gramstock/identity-ui/api";
import { identityMessages, type Locale } from "@gramstock/identity-ui/messages";
import { Button } from "@gramstock/ui/components/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@gramstock/ui/components/dropdown-menu";
import { PersonMark } from "@gramstock/ui/components/person-mark";
import { changedPerson } from "../session.ts";

function useAccount(locale: Locale) {
  const api = useIdentityApi();
  const auth = useAuthApi();
  const me = useQuery(api.identity.getMe.queryOptions()).data;
  const signOut = useMutation({ mutationFn: auth.signOut, onSuccess: () => { changedPerson("/sign-in"); } });
  return { t: identityMessages(locale), me, signOut };
}

export function SideAccount(props: { locale: Locale }) {
  const { t, me, signOut } = useAccount(props.locale);
  if (me === undefined) {
    return null;
  }
  return (
    <div className="p-2">
      {signOut.isError ? <p role="alert" className="px-2 text-sm text-destructive">{t("error_other")}</p> : null}
      <DropdownMenu>
        <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-md p-2 text-start outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50">
          <PersonMark name={me.display_name} colour={me.colour} />
          <span className="flex min-w-0 flex-1 flex-col">
            <bdi className="truncate text-sm font-medium">{me.display_name}</bdi>
            <span className="truncate text-xs text-muted-foreground">{t(me.role === "owner" ? "role_owner" : "role_member")}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-48">
          <DropdownMenuItem className="min-h-11 px-3" onSelect={() => { signOut.mutate(); }}>{t("sign_out")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function SheetAccount(props: { locale: Locale }) {
  const { t, me, signOut } = useAccount(props.locale);
  if (me === undefined) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1 border-t pt-2">
      {signOut.isError ? <p role="alert" className="px-2 text-sm text-destructive">{t("error_other")}</p> : null}
      <div className="flex min-h-12 items-center gap-3 px-2">
        <PersonMark name={me.display_name} colour={me.colour} />
        <bdi className="min-w-0 flex-1 truncate">{me.display_name}</bdi>
        <Button type="button" variant="ghost" className="h-11 px-3" disabled={signOut.isPending} onClick={() => { signOut.mutate(); }}>{t("sign_out")}</Button>
      </div>
    </div>
  );
}
