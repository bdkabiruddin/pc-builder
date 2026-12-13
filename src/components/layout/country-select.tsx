"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { GlobeIcon } from "@/components/ui/icons";
import { REGIONS, type RegionCode } from "@/domain/pricing/regions";
import { cn } from "@/lib/cn";
import { setCountry, useCountry } from "./country-store";

/**
 * Country picker: decides which shops and prices are shown across the site. A native select keeps
 * the platform picker (wheel on phones) and accessibility; it is laid transparently over a compact
 * label so phones show only the country code.
 */
export function CountrySelect({
  defaultRegion,
  id = "country-select",
  className,
}: {
  defaultRegion: RegionCode;
  id?: string;
  className?: string;
}) {
  const router = useRouter();
  const country = useCountry(defaultRegion);
  const [pending, startTransition] = useTransition();
  return (
    <div
      className={cn(
        "relative inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-sm font-medium text-fg has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-offset-2 has-[select:focus-visible]:outline-ring hover:bg-surface-2 pointer-coarse:h-10",
        className,
      )}
    >
      <GlobeIcon className={cn("size-4 shrink-0 text-fg-muted", pending && "animate-pulse")} />
      <span aria-hidden className="sm:hidden">
        {country.code}
      </span>
      <span aria-hidden className="hidden sm:inline">
        {country.name} · {country.currency}
      </span>
      <svg viewBox="0 0 24 24" aria-hidden className="size-3.5 shrink-0 text-fg-muted">
        <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
      <label htmlFor={id} className="sr-only">
        Country for shops and prices
      </label>
      <select
        id={id}
        value={country.code}
        title="Country for shops and prices"
        onChange={(event) => {
          setCountry(event.target.value as RegionCode);
          // Server-rendered prices and shop lists depend on the country: re-render them.
          startTransition(() => router.refresh());
        }}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
      >
        {REGIONS.map((region) => (
          <option key={region.code} value={region.code}>
            {region.name} · {region.currency}
          </option>
        ))}
      </select>
    </div>
  );
}
