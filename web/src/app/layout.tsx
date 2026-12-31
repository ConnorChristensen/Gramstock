import type { Viewport } from "next";
import type { ReactNode } from "react";
import { isRightToLeft } from "@gramstock/shared/pseudo-locale";
import "./globals.css";
import { requestLocale } from "../locale.ts";
import { Providers } from "./providers.tsx";
import { Shell } from "./shell.tsx";

/** Tells the browser before the stylesheet arrives, so a dark device sees no white flash. */
export const viewport: Viewport = { colorScheme: "light dark" };

export default async function Layout(props: { children: ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} dir={isRightToLeft(locale) ? "rtl" : "ltr"}>
      <body>
        <Providers>
          <Shell locale={locale}>{props.children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
