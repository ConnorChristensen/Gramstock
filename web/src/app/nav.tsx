"use client";
// The shell's navigation: one bar on every screen, with the screens' own titles as labels (so it adds no messages of its own).
import { usePathname } from "next/navigation";
import { catalogMessages } from "@gramstock/catalog-ui/messages";
import { stockMessages, type Locale } from "@gramstock/stock-ui/messages";

export function Nav(props: { locale: Locale }) {
  const pathname = usePathname();
  const stock = stockMessages(props.locale);
  const catalog = catalogMessages(props.locale);
  const links = [
    { href: "/stock", label: stock("title") },
    { href: "/expiring", label: stock("expiring_title") },
    { href: "/foods", label: catalog("browse_title") },
    { href: "/settings", label: stock("settings_title") },
  ];
  return (
    <nav className="sticky top-0 z-20 flex gap-1 overflow-x-auto border-b bg-background px-2 py-1">
      {links.map((link) => {
        const current = pathname === link.href || (link.href === "/foods" && pathname.startsWith("/foods/"));
        return (
          <a key={link.href} href={link.href} aria-current={current ? "page" : undefined} className={`rounded-md px-3 py-2 text-sm whitespace-nowrap ${current ? "bg-secondary font-medium" : "text-muted-foreground hover:bg-muted"}`}>
            {link.label}
          </a>
        );
      })}
    </nav>
  );
}
