import type { Viewport } from "next";
import type { ReactNode } from "react";
import { isRightToLeft } from "@gramstock/shared/pseudo-locale";
import "./globals.css";
import { requestLocale } from "../locale.ts";
import { BottomBar, NotLive, SideBar } from "./nav.tsx";
import { Providers } from "./providers.tsx";

/** Tells the browser before the stylesheet arrives, so a dark device sees no white flash. */
export const viewport: Viewport = { colorScheme: "light dark" };

export default async function Layout(props: { children: ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} dir={isRightToLeft(locale) ? "rtl" : "ltr"}>
      <body>
        <Providers>
          <div className="flex min-h-dvh">
            <SideBar locale={locale} />
            <div className="flex min-w-0 flex-1 flex-col">
              <NotLive locale={locale} />
              <div className="flex-1">{props.children}</div>
              <BottomBar locale={locale} />
            </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
