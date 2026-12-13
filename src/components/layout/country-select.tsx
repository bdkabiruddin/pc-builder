"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { GlobeIcon } from "@/components/ui/icons";
import { REGIONS, type RegionCode } from "@/domain/pricing/regions";
import { cn } from "@/lib/cn";
import { setCountry, useCountry } from "./country-store";

/** Country picker: decides which shops and prices are shown across the site. */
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
    <div className={cn("relative flex items-center", className)}>
      <label htmlFor={id} className="sr-only">
        Country for shops and prices
      </label>
      <GlobeIcon
        className={cn(
          "pointer-events-none absolute left-2 size-4 text-fg-muted",
          pending && "animate-pulse",
        )}
      />
      <select
        id={id}
        value={country.code}
        title="Country for shops and prices"
        onChange={(event) => {
          setCountry(event.target.value as RegionCode);
          // Server-rendered prices and shop lists depend on the country: re-render them.
          startTransition(() => router.refresh());
        }}
        className="h-9 max-w-[9.5rem] cursor-pointer appearance-none truncate rounded-lg border border-border bg-surface py-1 pr-2 pl-7 text-sm font-medium text-fg hover:bg-surface-2 sm:max-w-none"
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
