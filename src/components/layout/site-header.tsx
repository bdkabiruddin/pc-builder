import Link from "next/link";
import { Suspense } from "react";
import { isRegionCode, type RegionCode } from "@/domain/pricing/regions";
import { ActiveNavLinks } from "./active-nav-links";
import { CountrySelect } from "./country-select";
import { NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight text-fg">
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect x="3" y="3" width="26" height="26" rx="7" className="fill-accent" />
        <rect
          x="10"
          y="10"
          width="12"
          height="12"
          rx="2.5"
          className="fill-accent-fg"
          opacity="0.95"
        />
        <path
          d="M13 3v4M19 3v4M13 25v4M19 25v4M3 13h4M3 19h4M25 13h4M25 19h4"
          className="stroke-accent-fg"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>
      <span>
        PC<span className="text-accent">Builder</span>
      </span>
    </span>
  );
}

// Read without the env() validator so the header stays part of the prerendered shell.
const DEFAULT_REGION: RegionCode = isRegionCode(process.env.DEFAULT_REGION)
  ? process.env.DEFAULT_REGION
  : "BD";

export function SiteHeader() {
  return (
    <header
      className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur supports-[backdrop-filter]:bg-bg/70"
      data-print="hide"
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Link href="/" aria-label="PC Builder home" className="-m-1 shrink-0 rounded-lg p-1">
          <Logo />
        </Link>
        {/* Phones use the bottom tab bar (MobileTabBar) instead of this row. */}
        <div className="flex-1 sm:hidden" />
        <nav
          aria-label="Main"
          className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto sm:flex"
        >
          {/* The active link depends on the URL: stream it so every route keeps a static shell. */}
          <Suspense fallback={<NavLinks pathname={null} />}>
            <ActiveNavLinks />
          </Suspense>
        </nav>
        <CountrySelect defaultRegion={DEFAULT_REGION} />
        <ThemeToggle />
      </div>
    </header>
  );
}
