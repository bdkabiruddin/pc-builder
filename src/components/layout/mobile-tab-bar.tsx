"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookIcon, GridIcon, StoreIcon, WrenchIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { NAV_ITEMS } from "./nav-links";

const ICONS: Record<(typeof NAV_ITEMS)[number]["href"], typeof GridIcon> = {
  "/builder": WrenchIcon,
  "/components": GridIcon,
  "/shops": StoreIcon,
  "/methodology": BookIcon,
};

/** Bottom navigation for phones (thumb reach); the header nav takes over from `sm` up. */
export function MobileTabBar({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Main"
      data-print="hide"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <ul className="grid grid-cols-4">
        {NAV_ITEMS.map((item) => {
          const Icon = ICONS[item.href];
          const active =
            pathname !== null && (pathname === item.href || pathname.startsWith(`${item.href}/`));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium",
                  active ? "text-accent" : "text-fg-muted",
                )}
              >
                <Icon className="size-5" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function ActiveMobileTabBar() {
  return <MobileTabBar pathname={usePathname()} />;
}
