"use client";
// The settings page, told whether the person asking is an organiser: stock's own screens don't know who is asking.
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { useIdentityApi } from "@gramstock/identity-ui/api";
import { SettingsView } from "@gramstock/stock-ui/settings-view";

export function Settings(props: Omit<ComponentProps<typeof SettingsView>, "readOnly">) {
  const api = useIdentityApi();
  // Until it is known, an organiser's screen: the host refuses anyone else's change.
  const role = useQuery(api.identity.getMe.queryOptions()).data?.role;
  return <SettingsView {...props} readOnly={role === "member"} />;
}
