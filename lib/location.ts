import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { geocodePincode } from "@/lib/maps";
import { cellForPoint, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import type { ServiceZone, PincodeGeo } from "@/generated/prisma/client";

export const LOCATION_COOKIE = "pn_location";

export type ResolvedLocation = {
  pincode: string;
  lat?: number;
  lng?: number;
  zoneId?: string;
  source: "cookie" | "address";
};

export type LocationCookieValue = {
  pincode: string;
  lat?: number;
  lng?: number;
  zoneId?: string;
};

export function isValidPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode);
}

/** Read and parse the location cookie. Malformed values are ignored, not thrown. */
export async function readLocationCookie(): Promise<LocationCookieValue | null> {
  const store = await cookies();
  const raw = store.get(LOCATION_COOKIE)?.value;
  if (!raw) return null;

  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as LocationCookieValue;
    if (!parsed?.pincode || !isValidPincode(parsed.pincode)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Where is this visitor?
 * Cookie first (works logged-out), then the user's default address.
 * Null means "we do not know" — callers prompt for a pincode.
 */
export async function resolveCustomerLocation(): Promise<ResolvedLocation | null> {
  const cookie = await readLocationCookie();
  if (cookie) {
    return { ...cookie, source: "cookie" };
  }

  const session = await auth();
  if (!session?.user?.id) return null;

  const address = await prisma.address.findFirst({
    where: { userId: session.user.id, isDefault: true },
  });
  if (!address?.pincode) return null;

  return {
    pincode: address.pincode,
    lat: address.latitude ?? undefined,
    lng: address.longitude ?? undefined,
    source: "address",
  };
}

// A well-formed pincode Google cannot resolve (or that fails while Maps is
// unreachable) is negatively cached for this long, so repeated lookups for
// the same anonymous visitor's cookie — every page render, every "Check
// delivery" click — don't re-hit the geocoder. In-process only: worst case
// each server instance re-learns a dead pincode once per TTL, which is fine
// for a cost guard, not a correctness guarantee.
const NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const unresolvedPincodes = new Map<string, number>();

// Unlike lib/rate-limit.ts's buckets (which self-expire in size because
// every key is re-created on its own fixed window), unresolvedPincodes
// entries are only ever added or refreshed, never removed except on a
// successful geocode -- a permanently-unresolvable pincode would otherwise
// sit in the map forever. Sweep it on the same cadence lib/rate-limit.ts
// uses for its buckets.
let opsSinceSweep = 0;
const SWEEP_EVERY = 500;

function sweepUnresolvedPincodes() {
  opsSinceSweep += 1;
  if (opsSinceSweep < SWEEP_EVERY) return;
  opsSinceSweep = 0;

  const now = Date.now();
  for (const [pincode, since] of unresolvedPincodes) {
    if (now - since >= NEGATIVE_CACHE_TTL_MS) unresolvedPincodes.delete(pincode);
  }
}

// Dedupes concurrent lookups for the same pincode (e.g. two first-ever
// requests racing) down to a single geocode attempt, and — combined with
// the negative cache above — collapses the sequential setLocation →
// checkDeliveryAvailability → resolveServiceZone chain from up to three
// geocode calls per user action down to at most one.
const inFlightGeocodes = new Map<string, Promise<PincodeGeo | null>>();

/**
 * Geocode a pincode once, ever. Subsequent lookups hit PincodeGeo, or the
 * negative cache if Google could not resolve it last time.
 * Returns null if Maps is unavailable or the pincode is unresolvable —
 * callers fall back to pincode matching. Never throws: a geocode/DB failure
 * here must not take down DeliveryPromise or any other caller (spec §7).
 */
export async function getPincodeGeo(pincode: string): Promise<PincodeGeo | null> {
  sweepUnresolvedPincodes();

  const inFlight = inFlightGeocodes.get(pincode);
  if (inFlight) return inFlight;

  const attempt = (async (): Promise<PincodeGeo | null> => {
    try {
      const cached = await prisma.pincodeGeo.findUnique({ where: { pincode } });
      if (cached) return cached;

      const negativeSince = unresolvedPincodes.get(pincode);
      if (negativeSince !== undefined && Date.now() - negativeSince < NEGATIVE_CACHE_TTL_MS) {
        return null;
      }

      const geo = await geocodePincode(pincode);
      if (!geo) {
        unresolvedPincodes.set(pincode, Date.now());
        return null;
      }

      // upsert, not create: two concurrent first-ever requests for the same
      // pincode must not race to a P2002 unique-constraint violation.
      const record = await prisma.pincodeGeo.upsert({
        where: { pincode },
        create: {
          pincode,
          lat: geo.lat,
          lng: geo.lng,
          h3Cell: cellForPoint(geo.lat, geo.lng, DEFAULT_H3_RESOLUTION),
          city: geo.city,
          state: geo.state,
        },
        update: {
          lat: geo.lat,
          lng: geo.lng,
          h3Cell: cellForPoint(geo.lat, geo.lng, DEFAULT_H3_RESOLUTION),
          city: geo.city,
          state: geo.state,
        },
      });
      unresolvedPincodes.delete(pincode);
      return record;
    } catch (error) {
      // Deliberately NOT negative-cached. This catch covers thrown failures
      // — a database blip on the read/upsert — not "Google says this pincode
      // does not exist" (geocodePincode returns null for that, handled
      // above). Caching a transient error would suppress a perfectly valid
      // pincode for the whole TTL, turning a momentary outage into hours of
      // wrongly-unserviceable addresses.
      console.warn("[location] pincode geocode/persist failed", pincode, error);
      return null;
    } finally {
      inFlightGeocodes.delete(pincode);
    }
  })();

  inFlightGeocodes.set(pincode, attempt);
  return attempt;
}

/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Find the active service zone covering a location.
 *
 * Three steps, cheapest first:
 *   1. exact pincode membership — no Maps call, covers every seeded zone
 *   2. H3 cell membership — precise, handles irregular coverage
 *   3. radius fallback — only for zones with no generated coverage yet
 *
 * When several zones match, the one whose fulfilment location is nearest
 * wins. Deterministic, and it favours the faster delivery.
 */
export async function resolveServiceZone(
  pincode: string,
  lat?: number,
  lng?: number
): Promise<ServiceZone | null> {
  // 1 — exact pincode
  const byPincode = await prisma.serviceZone.findFirst({
    where: { pincodes: { has: pincode }, isActive: true },
  });
  if (byPincode) return byPincode;

  // Resolve coordinates for steps 2 and 3.
  let point: { lat: number; lng: number } | null =
    lat !== undefined && lng !== undefined ? { lat, lng } : null;
  if (!point) {
    const geo = await getPincodeGeo(pincode);
    if (geo) point = { lat: geo.lat, lng: geo.lng };
  }
  if (!point) return null; // Maps unavailable — pincode matching was our only option

  // 2 — H3 cell membership
  const cell = cellForPoint(point.lat, point.lng, DEFAULT_H3_RESOLUTION);
  const byCell = await prisma.serviceZone.findMany({
    where: { h3Cells: { has: cell }, isActive: true },
    include: { fulfilmentLocation: true },
  });
  if (byCell.length > 0) return nearestZone(byCell, point);

  // 3 — radius fallback, only for zones without generated coverage
  const uncovered = await prisma.serviceZone.findMany({
    where: { isActive: true, h3Cells: { isEmpty: true } },
    include: { fulfilmentLocation: true },
  });

  const inRadius = uncovered.filter((zone) => {
    const originLat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
    const originLng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
    if (originLat == null || originLng == null || zone.radius == null) return false;
    return haversineKm({ lat: originLat, lng: originLng }, point) <= zone.radius;
  });

  return inRadius.length > 0 ? nearestZone(inRadius, point) : null;
}

type ZoneWithLocation = ServiceZone & {
  fulfilmentLocation: { latitude: number | null; longitude: number | null } | null;
};

/**
 * Pick the zone whose origin is closest to the customer.
 *
 * Zones without usable coordinates cannot be compared by distance at all —
 * an earlier version let them win by accident, so when NO candidate had
 * coordinates the caller silently got whichever zone the database happened
 * to return first. Rank the measurable ones by distance and fall back to a
 * stable id sort, so the same data always yields the same zone.
 */
function nearestZone(
  zones: ZoneWithLocation[],
  point: { lat: number; lng: number }
): ServiceZone {
  if (zones.length === 1) return zones[0];

  const measurable = zones
    .map((zone) => ({ zone, origin: zoneOrigin(zone) }))
    .filter((z): z is { zone: ZoneWithLocation; origin: { lat: number; lng: number } } =>
      z.origin !== null
    );

  if (measurable.length > 0) {
    // Break an exact distance tie on id rather than on array order — two
    // zones sharing a fulfilment location are equidistant from everywhere,
    // and `<` alone would let the database's row order decide.
    return measurable
      .map((m) => ({ ...m, distance: haversineKm(m.origin, point) }))
      .sort((a, b) =>
        a.distance !== b.distance
          ? a.distance - b.distance
          : a.zone.id.localeCompare(b.zone.id)
      )[0].zone;
  }

  // Nothing is measurable. Any choice is arbitrary, so make it deterministic
  // rather than dependent on row order.
  return [...zones].sort((a, b) => a.id.localeCompare(b.id))[0];
}

function zoneOrigin(zone: ZoneWithLocation): { lat: number; lng: number } | null {
  const lat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
  const lng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
  return lat != null && lng != null ? { lat, lng } : null;
}
