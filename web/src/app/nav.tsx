"use client";
// The shell's navigation, as the designs draw it (web/docs/navigation.md): a side bar on a wide screen and a bar at the bottom on a
// phone, with the screens' own titles as labels (so it adds no words of its own). Only the screens of the installed modules are listed.
// The side bar has the household's name under the app's.
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Carrot, CookingPot, Ellipsis, House, Package, Scale, ScanBarcode, Settings, ShoppingCart, Utensils, WifiOff, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { catalogMessages } from "@gramstock/catalog-ui/messages";
import { useIdentityApi } from "@gramstock/identity-ui/api";
import { plannerMessages } from "@gramstock/planner-ui/messages";
import { recipesMessages } from "@gramstock/recipes-ui/messages";
import { shoppingMessages } from "@gramstock/shopping-ui/messages";
import { stockMessages, type Locale } from "@gramstock/stock-ui/messages";
import { todayMessages } from "@gramstock/today-ui/messages";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@gramstock/ui/components/dialog";
import { useLiveStatus } from "../live/live-updates.tsx";
import { SheetAccount, SideAccount } from "./account.tsx";

/** A name, so it is the same in every language. */
const APP_NAME = "Gramstock";

interface Destination {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly current: boolean;
}

/** In the side bar's order. */
function useDestinations(locale: Locale): Destination[] {
  const pathname = usePathname();
  const stock = stockMessages(locale);
  const catalog = catalogMessages(locale);
  const links = [
    { href: "/scan", label: stock("scan_title"), icon: ScanBarcode },
    { href: "/log", label: recipesMessages(locale)("log_title"), icon: Utensils },
    { href: "/today", label: todayMessages(locale)("title"), icon: House },
    { href: "/plan", label: plannerMessages(locale)("title"), icon: CalendarDays },
    { href: "/shopping", label: shoppingMessages(locale)("title"), icon: ShoppingCart },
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
      <SideAccount locale={props.locale} />
    </aside>
  );
}

/** The phone bar's places, Scan in the middle; the rest are in the sheet behind More. */
const ON_THE_BAR = ["/today", "/plan", "/scan", "/shopping"];

const BAR_ITEM = "flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function BarLabel(props: { label: string; icon: LucideIcon; scan?: boolean }) {
  const Icon = props.icon;
  return (
    <>
      <span className={`flex h-7 items-center justify-center ${props.scan === true ? "w-11 rounded-full bg-primary text-primary-foreground" : ""}`}>
        <Icon className="size-5 shrink-0" aria-hidden="true" />
      </span>
      <span className="max-w-full truncate px-0.5 leading-tight">{props.label}</span>
    </>
  );
}

/** Phones: within thumb reach, with Scan marked out (H3). A bar of more than five has targets too small for a thumb. */
export function BottomBar(props: { locale: Locale }) {
  const destinations = useDestinations(props.locale);
  const stock = stockMessages(props.locale);
  const [open, setOpen] = useState(false);
  const bar = ON_THE_BAR.flatMap((href) => destinations.filter((destination) => destination.href === href));
  const more = destinations.filter((destination) => !ON_THE_BAR.includes(destination.href));
  const inMore = more.some((destination) => destination.current);
  return (
    <nav className="sticky bottom-0 z-20 flex border-t bg-background px-1 md:hidden">
      {bar.map(({ href, label, icon, current }) => (
        <a key={href} href={href} aria-current={current ? "page" : undefined} className={`${BAR_ITEM} ${current ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
          <BarLabel label={label} icon={icon} scan={href === "/scan"} />
        </a>
      ))}
      <button type="button" aria-haspopup="dialog" aria-expanded={open} className={`${BAR_ITEM} ${inMore ? "font-semibold text-foreground" : "text-muted-foreground"}`} onClick={() => { setOpen(true); }}>
        <BarLabel label={stock("nav_more")} icon={Ellipsis} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={stock("barcode_close")} aria-describedby={undefined} className="top-auto bottom-0 max-w-full translate-y-0 rounded-b-none">
          <DialogHeader>
            <DialogTitle>{stock("nav_more")}</DialogTitle>
          </DialogHeader>
          <ul className="flex flex-col">
            {more.map(({ href, label, icon: Icon, current }) => (
              <li key={href}>
                <a href={href} aria-current={current ? "page" : undefined} className={`flex min-h-12 items-center gap-3 rounded-md px-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${current ? "bg-accent font-medium" : ""}`}>
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <SheetAccount locale={props.locale} />
        </DialogContent>
      </Dialog>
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
