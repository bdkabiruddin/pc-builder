import { useSyncExternalStore } from "react";
import {
  isRegionCode,
  REGION_COOKIE,
  REGIONS,
  type Region,
  type RegionCode,
  regionByCode,
} from "@/domain/pricing/regions";

/**
 * The visitor's country, kept in a first-party cookie so server rendering (shops, prices) and the
 * browser agree. No account and no tracking: it only selects which shops and prices are shown.
 */
const CHANGE_EVENT = "pcb:country-change";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function readCountry(): RegionCode | null {
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${REGION_COOKIE}=`));
  const value = entry?.slice(REGION_COOKIE.length + 1);
  return isRegionCode(value) ? value : null;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function setCountry(code: RegionCode): void {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${REGION_COOKIE}=${code}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax${secure}`;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The chosen country; `fallback` (the server default) until one is chosen or during hydration. */
export function useCountry(fallback: RegionCode): Region {
  const code = useSyncExternalStore(subscribe, readCountry, () => null);
  return regionByCode(code ?? fallback) ?? REGIONS[0];
}
