import { resolveServiceZone, getPincodeGeo } from "@/lib/location";
import type { LocationContext } from "./types";

/**
 * The single location-resolution path for the commerce engine (spec §9).
 * Cart/checkout resolves the pincode/lat/lng triple from the `pn_location`
 * cookie (or the user's default address as a fallback — see
 * resolveCustomerLocation in lib/location.ts); order creation resolves it
 * from the SHIPPING ADDRESS the order is actually going to. Both then call
 * this same function so a rule (SERVICE_ZONE/CITY/REGION/...) evaluates
 * identically in both places for the same coordinates.
 */
export async function resolveLocationContext(
  pincode: string,
  lat?: number,
  lng?: number
): Promise<LocationContext> {
  const serviceZone = await resolveServiceZone(pincode, lat, lng);
  // location.state is still a live condition field (evaluator.ts's
  // "location.state") — PincodeGeo is the only source for it here, since
  // ServiceZone does not carry a state.
  const geo = await getPincodeGeo(pincode);

  return {
    city: serviceZone?.city,
    state: geo?.state ?? undefined,
    region: serviceZone?.region ?? undefined,
    pincode,
    serviceZoneId: serviceZone?.id,
    fulfilmentLocationId: serviceZone?.fulfilmentLocationId ?? undefined,
    latitude: lat ?? geo?.lat ?? undefined,
    longitude: lng ?? geo?.lng ?? undefined,
  };
}
