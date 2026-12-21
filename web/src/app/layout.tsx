import type { ReactNode } from "react";
import { Providers } from "./providers.tsx";

export default function Layout(props: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{props.children}</Providers>
      </body>
    </html>
  );
}
