// The language of a request. Until sign-in exists (milestone 8) the person's language is not known to the web
// app, so it follows the browser's Accept-Language header; GRAMSTOCK_WEB_LOCALE overrides it. Only languages
// with messages are offered.
import { headers } from "next/headers";
import type { Locale } from "@gramstock/stock-ui/messages";

function localeFrom(value: string): Locale | null {
  const language = value.trim().toLowerCase().split(/[-_;]/u)[0];
  return language === "en" || language === "nl" ? language : null;
}

export async function requestLocale(): Promise<Locale> {
  const forced = process.env["GRAMSTOCK_WEB_LOCALE"];
  if (forced !== undefined && localeFrom(forced) !== null) {
    return localeFrom(forced) ?? "en";
  }
  const accepted = (await headers()).get("accept-language") ?? "";
  for (const part of accepted.split(",")) {
    const locale = localeFrom(part);
    if (locale !== null) {
      return locale;
    }
  }
  return "en";
}
