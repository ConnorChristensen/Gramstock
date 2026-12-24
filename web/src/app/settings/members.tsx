"use client";
// The Members card with each person's usual portion, which is the planner's and which identity can't import.
import { MembersCard } from "@gramstock/identity-ui/members-card";
import type { Locale } from "@gramstock/identity-ui/messages";
import { UsualPortionField } from "@gramstock/planner-ui/usual-portion";

export function Members(props: { locale: Locale }) {
  return <MembersCard locale={props.locale} detail={(personId, name) => <UsualPortionField locale={props.locale} personId={personId} name={name} />} />;
}
