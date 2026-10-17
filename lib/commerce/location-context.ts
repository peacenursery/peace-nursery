import { resolveCoverage } from "@/lib/coverage";
import type { LocationContext } from "./types";

/**
 * The single location-resolution path for the commerce engine (spec §9).
 * Cart/checkout resolves the pincode/lat/lng triple from the `pn_location`
 * cookie (or the user's default address as a fallback — see
 * resolveCustomerLocation in lib/location.ts); order creation resolves it
 * from the SHIPPING ADDRESS the order is actually going to. Both then call
 * this same function so a rule (MARKET/OUTLET/CITY/...) evaluates
 * identically in both places for the same coordinates.
 */
export async function resolveLocationContext(
  pincode: string,
  lat?: number,
  lng?: number
): Promise<LocationContext> {
  const coverage = await resolveCoverage(pincode, lat, lng);

  return {
    city: coverage.market?.name ?? coverage.city ?? undefined,
    state: coverage.state ?? undefined,
    // REGION scopes are written as state names ("Jharkhand").
    region: coverage.state ?? undefined,
    pincode,
    marketId: coverage.market?.id,
    outletId: coverage.local[0]?.id,
    latitude: lat,
    longitude: lng,
  };
}
