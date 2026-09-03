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

/**
 * Geocode a pincode once, ever. Subsequent lookups hit PincodeGeo.
 * Returns null if Maps is unavailable — callers fall back to pincode matching.
 */
export async function getPincodeGeo(pincode: string): Promise<PincodeGeo | null> {
  const cached = await prisma.pincodeGeo.findUnique({ where: { pincode } });
  if (cached) return cached;

  const geo = await geocodePincode(pincode);
  if (!geo) return null;

  return prisma.pincodeGeo.create({
    data: {
      pincode,
      lat: geo.lat,
      lng: geo.lng,
      h3Cell: cellForPoint(geo.lat, geo.lng, DEFAULT_H3_RESOLUTION),
      city: geo.city,
      state: geo.state,
    },
  });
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

function nearestZone(
  zones: ZoneWithLocation[],
  point: { lat: number; lng: number }
): ServiceZone {
  if (zones.length === 1) return zones[0];

  return zones.reduce((best, zone) => {
    const bestOrigin = zoneOrigin(best);
    const zoneOriginPoint = zoneOrigin(zone);
    if (!zoneOriginPoint) return best;
    if (!bestOrigin) return zone;
    return haversineKm(zoneOriginPoint, point) < haversineKm(bestOrigin, point)
      ? zone
      : best;
  });
}

function zoneOrigin(zone: ZoneWithLocation): { lat: number; lng: number } | null {
  const lat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
  const lng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
  return lat != null && lng != null ? { lat, lng } : null;
}
