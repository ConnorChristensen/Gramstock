"use client";
// The shell's navigation, as the designs draw it (web/docs/navigation.md): a side bar on a wide screen and a bar at the bottom on a
// phone, with the screens' own titles as labels (so it adds no words of its own). Only the screens of the installed modules are listed.
// The side bar has the household's name under the app's.
import { useQuery } from "@tanstack/react-query";
import { Carrot, CookingPot, Package, Scale, ScanBarcode, Settings, WifiOff, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { catalogMessages } from "@gramstock/catalog-ui/messages";
import { useIdentityApi } from "@gramstock/identity-ui/api";
import { recipesMessages } from "@gramstock/recipes-ui/messages";
import { stockMessages, type Locale } from "@gramstock/stock-ui/messages";
import { useLiveStatus } from "../live/live-updates.tsx";

/** A name, so it is the same in every language. */
const APP_NAME = "Gramstock";

interface Destination {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly current: boolean;
}

/** In the side bar's order, which is the phone bar's too. */
function useDestinations(locale: Locale): Destination[] {
  const pathname = usePathname();
  const stock = stockMessages(locale);
  const catalog = catalogMessages(locale);
  const links = [
    { href: "/scan", label: stock("scan_title"), icon: ScanBarcode },
    { href: "/stock", label: stock("title"), icon: Package },
    { href: "/recipes", label: recipesMessages(locale)("title"), icon: CookingPot },
    { href: "/foods", label: catalog("browse_title"), icon: Carrot },
    { href: "/settings", label: stock("settings_title"), icon: Settings },
  ];
  return links.map((link) => ({ ...link, current: pathname === link.href || pathname.startsWith(`${link.href}/`) }));
}

/** Wide screens: at the start edge, with the app's name at the top. */
export function SideBar(props: { locale: Locale }) {
  const destinations = useDestinations(props.locale);
  const api = useIdentityApi();
  // Until it is read, or if it can't be, the app's name stands alone.
  const household = useQuery(api.identity.getHousehold.queryOptions()).data?.name;
  return (
    <aside className="sticky top-0 flex h-dvh w-56 shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground max-md:hidden">
      <div className="flex items-center gap-2 p-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Scale className="size-4" aria-hidden="true" />
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold">{APP_NAME}</span>
          {household === undefined ? null : (
            <bdi data-slot="household-name" className="truncate text-xs text-muted-foreground">{household}</bdi>
          )}
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        {destinations.map(({ href, label, icon: Icon, current }) => (
          <a key={href} href={href} aria-current={current ? "page" : undefined} className={`flex h-8 items-center gap-2 rounded-md p-2 text-sm outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50 ${current ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : ""}`}>
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </a>
        ))}
      </nav>
    </aside>
  );
}

/** Phones: within thumb reach, with Scan marked out (H3). */
export function BottomBar(props: { locale: Locale }) {
  const destinations = useDestinations(props.locale);
  return (
    <nav className="sticky bottom-0 z-20 flex border-t bg-background px-1 md:hidden">
      {destinations.map(({ href, label, icon: Icon, current }) => (
        <a key={href} href={href} aria-current={current ? "page" : undefined} className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${current ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
          <span className={`flex h-7 items-center justify-center ${href === "/scan" ? "w-11 rounded-full bg-primary text-primary-foreground" : ""}`}>
            <Icon className="size-5 shrink-0" aria-hidden="true" />
          </span>
          <span className="max-w-full truncate px-0.5 leading-tight">{label}</span>
        </a>
      ))}
    </nav>
  );
}

/** J8: a screen that can't hear about changes says so above its content, and says nothing while it is connecting. */
export function NotLive(props: { locale: Locale }) {
  const live = useLiveStatus();
  if (live !== "offline") {
    return null;
  }
  return (
    <p role="status" className="sticky top-0 z-20 flex items-center gap-2 border-b bg-amber-100 px-4 py-1.5 text-sm text-amber-950 md:px-6 dark:bg-amber-950 dark:text-amber-100">
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      {stockMessages(props.locale)("not_live")}
    </p>
  );
}
