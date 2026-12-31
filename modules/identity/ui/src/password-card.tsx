"use client";
// Personal settings: a new password (A1), with the current one to check who is asking. Other devices are signed out.
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { PASSWORD_MIN } from "@gramstock/identity-contract/auth";
import { useAuthApi } from "./api.tsx";
import { cardClass, Failure, SaveLine } from "./card.tsx";
import { errorMessage } from "./errors.ts";
import { Field } from "./fields.tsx";
import { identityMessages, type Locale } from "./messages.ts";

export function PasswordCard(props: { locale: Locale }) {
  const t = useMemo(() => identityMessages(props.locale), [props.locale]);
  const auth = useAuthApi();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [tried, setTried] = useState(false);
  const change = useMutation({
    mutationFn: auth.changePassword,
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setTried(false);
    },
  });
  const short = Array.from(next.normalize("NFC")).length < PASSWORD_MIN;
  return (
    <form
      className={cardClass}
      noValidate
      aria-label={t("password_title")}
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (current !== "" && !short) {
          change.mutate({ current_password: current, new_password: next });
        }
      }}
    >
      <h2 className="font-semibold">{t("password_title")}</h2>
      <Field label={t("current_password_label")} hint={t("current_password_hint")} type="password" autoComplete="current-password" value={current} problem={tried && current === "" ? t("password_missing") : null} onChange={(event) => { setCurrent(event.target.value); change.reset(); }} />
      <Field label={t("new_password_label")} hint={t("new_password_hint", { count: PASSWORD_MIN })} type="password" autoComplete="new-password" value={next} problem={tried && short ? t("password_short", { count: PASSWORD_MIN }) : null} onChange={(event) => { setNext(event.target.value); change.reset(); }} />
      {change.isError ? <Failure>{errorMessage(t, change.error)}</Failure> : null}
      <SaveLine t={t} saved={change.isSuccess} saving={change.isPending} disabled={current === "" && next === ""} />
    </form>
  );
}
