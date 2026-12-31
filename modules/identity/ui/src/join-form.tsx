"use client";
// The page a one-time link opens: joining the household with a username and password (A2), or choosing a new password
// (A1). A link for someone who is already in the household has their name filled in.
import { ORPCError } from "@orpc/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { PASSWORD_MIN, type LinkView } from "@gramstock/identity-contract/auth";
import { IdentityError } from "@gramstock/identity-contract/errors";
import { Button } from "@gramstock/ui/components/button";
import { Skeleton } from "@gramstock/ui/components/skeleton";
import { useAuthApi } from "./api.tsx";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { Field } from "./fields.tsx";
import { identityMessages, type IdentityMessages, type Locale } from "./messages.ts";

function isDead(error: unknown): boolean {
  const refusal = error instanceof ORPCError ? IdentityError.safeParse(error.data) : null;
  return refusal?.success === true && refusal.data.code === "link_invalid";
}

export function JoinForm(props: { locale: Locale; token: string; done: () => void }) {
  const t = useMemo(() => identityMessages(props.locale), [props.locale]);
  const auth = useAuthApi();
  // Read once: using the link ends it, and it must not turn into "no longer works" while the page is left.
  const link = useQuery({ queryKey: ["auth", "link", props.token], queryFn: () => auth.readLink({ token: props.token }), retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false });
  const [dead, setDead] = useState(false);
  if (dead || (link.isError && link.data === undefined && isDead(link.error))) {
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">{t("link_dead_title")}</h1>
        <p className="text-sm text-muted-foreground">{t("link_dead_hint")}</p>
        <a href="/sign-in" className="text-sm font-medium underline underline-offset-4">{t("sign_in")}</a>
      </div>
    );
  }
  if (link.data === undefined) {
    return link.isError ? (
      <div className="flex flex-col gap-3">
        <Failure>{t("load_failed")}</Failure>
        <Button type="button" variant="outline" className="h-11 w-fit px-4" onClick={() => { void link.refetch(); }}>{t("retry")}</Button>
      </div>
    ) : (
      <div role="status">
        <span className="sr-only">{t("loading")}</span>
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  return <Accept t={t} token={props.token} link={link.data} done={props.done} died={() => { setDead(true); }} />;
}

function Accept({ t, token, link, done, died }: { t: IdentityMessages; token: string; link: LinkView; done: () => void; died: () => void }) {
  const auth = useAuthApi();
  const joining = link.purpose === "join";
  const [username, setUsername] = useState(link.name ?? "");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const accept = useMutation({
    mutationFn: auth.acceptLink,
    onSuccess: done,
    onError: (error) => {
      if (isDead(error)) {
        died();
      }
    },
  });
  const nameMissing = joining && username.trim() === "";
  const short = Array.from(password.normalize("NFC")).length < PASSWORD_MIN;
  const title = joining ? t("join_title", { household: link.household_name }) : t("new_password_title");
  let about = t("new_password_about", { name: link.name ?? "", household: link.household_name });
  if (joining) {
    about = link.invited_by_name === null ? t("join_about") : t("join_about_invited", { name: link.invited_by_name });
  }
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!nameMissing && !short) {
          accept.mutate(joining ? { token, username, password } : { token, password });
        }
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">
          {about} {t("required_note")}
        </p>
      </div>
      {accept.isError ? <Failure>{errorMessage(t, accept.error)}</Failure> : null}
      {joining ? (
        <Field label={t("username_label")} required hint={t("username_hint")} dir="auto" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} value={username} problem={tried && nameMissing ? t("username_missing") : null} onChange={(event) => { setUsername(event.target.value); }} />
      ) : null}
      <Field label={t("password_label")} required hint={t("password_hint", { count: PASSWORD_MIN })} type="password" autoComplete="new-password" value={password} problem={tried && short ? t("password_short", { count: PASSWORD_MIN }) : null} onChange={(event) => { setPassword(event.target.value); }} />
      <Button type="submit" className="h-11 w-full" disabled={accept.isPending || accept.isSuccess}>{joining ? title : t("new_password_save")}</Button>
    </form>
  );
}
