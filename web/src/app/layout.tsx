import type { ReactNode } from "react";
import "./globals.css";
import { requestLocale } from "../locale.ts";
import { Providers } from "./providers.tsx";

export default async function Layout(props: { children: ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale}>
      <body>
        <Providers>{props.children}</Providers>
      </body>
    </html>
  );
}
