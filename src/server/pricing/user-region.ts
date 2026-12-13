import "server-only";
import { cookies } from "next/headers";
import { REGION_COOKIE, REGIONS, type Region, regionByCode } from "@/domain/pricing/regions";
import { env } from "../config/env";

/** The configured default country (DEFAULT_REGION). */
export function defaultRegion(): Region {
  return regionByCode(env().DEFAULT_REGION) ?? REGIONS[0];
}

/**
 * The visitor's chosen country, from the country cookie set by the header selector; the default
 * country when none (or an unknown one) is set. Reading cookies makes the caller request-time.
 */
export async function userRegion(): Promise<Region> {
  const chosen = (await cookies()).get(REGION_COOKIE)?.value;
  return regionByCode(chosen) ?? defaultRegion();
}
