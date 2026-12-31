"use client";
// Around every page: the navigation, or for the pages that work without a session only the app's name and a card.
import { Scale } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { Locale } from "@gramstock/stock-ui/messages";
import { followPerson, isOpenPage } from "../session.ts";
import { BottomBar, NotLive, SideBar } from "./nav.tsx";

/** A name, so it is the same in every language. */
const APP_NAME = "Gramstock";

export function Shell(props: { locale: Locale; children: ReactNode }) {
  const pathname = usePathname();
  useEffect(followPerson, []);
  if (isOpenPage(pathname)) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-4">
        <div className="flex items-center gap-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Scale className="size-4" aria-hidden="true" />
          </div>
          <span className="font-semibold">{APP_NAME}</span>
        </div>
        <div className="w-full max-w-sm rounded-xl border p-5">{props.children}</div>
      </main>
    );
  }
  return (
    <div className="flex min-h-dvh">
      <SideBar locale={props.locale} />
      <div className="flex min-w-0 flex-1 flex-col">
        <NotLive locale={props.locale} />
        <div className="flex-1">{props.children}</div>
        <BottomBar locale={props.locale} />
      </div>
    </div>
  );
}
