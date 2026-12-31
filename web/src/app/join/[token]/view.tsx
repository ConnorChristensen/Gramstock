"use client";
import { JoinForm } from "@gramstock/identity-ui/join-form";
import type { Locale } from "@gramstock/identity-ui/messages";
import { changedPerson } from "../../../session.ts";

export function Join(props: { locale: Locale; token: string }) {
  return <JoinForm locale={props.locale} token={props.token} done={() => { changedPerson("/"); }} />;
}
