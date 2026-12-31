"use client";
import { SignInForm } from "@gramstock/identity-ui/sign-in-form";
import type { Locale } from "@gramstock/identity-ui/messages";
import { changedPerson, safeNext } from "../../session.ts";

export function SignIn(props: { locale: Locale; next: string | undefined }) {
  return <SignInForm locale={props.locale} done={() => { changedPerson(safeNext(props.next)); }} />;
}
