import Link from "next/link";
import { cn } from "@/lib/cn";

export const NAV_ITEMS = [
  { href: "/builder", label: "Builder" },
  { href: "/components", label: "Components" },
  { href: "/shops", label: "Shops" },
  { href: "/methodology", label: "Methodology" },
] as const;

/** Presentational nav; `pathname` is null while the active route is not yet known. */
export function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <>
      {NAV_ITEMS.map((item) => {
        const active =
          pathname !== null && (pathname === item.href || pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-lg px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors sm:px-3",
              active ? "bg-surface-3 text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </>
  );
}
