"use client";
// Signing in (A1). A wrong username and a wrong password are answered alike.
import { ORPCError } from "@orpc/client";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { IdentityError } from "@gramstock/identity-contract/errors";
import { Alert, AlertDescription, AlertTitle } from "@gramstock/ui/components/alert";
import { Button } from "@gramstock/ui/components/button";
import { useAuthApi } from "./api.tsx";
import { Failure } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { Field } from "./fields.tsx";
import { identityMessages, type Locale } from "./messages.ts";

function isWrong(error: unknown): boolean {
  const refusal = error instanceof ORPCError ? IdentityError.safeParse(error.data) : null;
  return refusal?.success === true && refusal.data.code === "wrong_credentials";
}

export function SignInForm(props: { locale: Locale; done: () => void }) {
  const t = useMemo(() => identityMessages(props.locale), [props.locale]);
  const auth = useAuthApi();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const signIn = useMutation({ mutationFn: auth.signIn, onSuccess: props.done });
  // Once signed in the page is being left, so the button stays off.
  const busy = signIn.isPending || signIn.isSuccess;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (username.trim() !== "" && password !== "") {
          signIn.mutate({ username, password });
        }
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">{t("sign_in_title")}</h1>
        <p className="text-sm text-muted-foreground">{t("required_note")}</p>
      </div>
      {signIn.isError ? (
        isWrong(signIn.error) ? (
          <Alert variant="destructive">
            <AlertTitle>{t("error_wrong_credentials")}</AlertTitle>
            <AlertDescription>{t("check_both")}</AlertDescription>
          </Alert>
        ) : (
          <Failure>{errorMessage(t, signIn.error)}</Failure>
        )
      ) : null}
      <Field label={t("username_label")} required dir="auto" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} problem={tried && username.trim() === "" ? t("username_missing") : null} onChange={(event) => { setUsername(event.target.value); }} />
      <Field label={t("password_label")} required type="password" autoComplete="current-password" value={password} problem={tried && password === "" ? t("password_missing") : null} onChange={(event) => { setPassword(event.target.value); }} />
      <Button type="submit" className="h-11 w-full" disabled={busy}>{t("sign_in")}</Button>
      <p className="text-sm text-muted-foreground">{t("forgotten_password")}</p>
    </form>
  );
}
