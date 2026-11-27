import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getPincodeGeo, haversineKm } from "@/lib/location";
import { cellForPoint, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { OUTLET_STATUSES, OUTLET_TYPES } from "@/lib/constants";

/**
 * Who can deliver to a pincode, and at which city's prices.
 *
 * This is the pincode gate (docs/MARKETPLACE_PLAN.md §9.1): an outlet whose
 * ServiceArea covers the pincode delivers there with its own riders; an own
 * outlet with courier switched on ships anywhere its exclusions allow. With
 * local outlets the customer sees their products plus platform products they
 * stock; with only a courier, platform products that outlet ships; with
 * neither, nothing is buyable.
 */

export type OutletRef = {
  id: string;
  slug: string;
  name: string;
  type: string;
  etaDaysMin: number;
  etaDaysMax: number;
  /** Takes cash on delivery (local outlets only; never set for courier). */
  codEnabled?: boolean;
};

export type Coverage = {
  pincode: string;
  /** The pricing market, or null for the national price. */
  market: { id: string; name: string; codEnabled: boolean } | null;
  /** Outlets delivering locally, nearest first. */
  local: OutletRef[];
  /** Own outlets that ship here by courier, fastest first. */
  courier: OutletRef[];
  state: string | null;
  city: string | null;
};

export type CoverageStatus = "LOCAL" | "COURIER" | "NONE";

export function coverageStatus(coverage: Coverage): CoverageStatus {
  if (coverage.local.length > 0) return "LOCAL";
  if (coverage.courier.length > 0) return "COURIER";
  return "NONE";
}

/** Every outlet that could fill a line here, local first. */
export function sourceOutletIds(coverage: Coverage): string[] {
  return [...new Set([...coverage.local, ...coverage.courier].map((o) => o.id))];
}

/**
 * Outlets that can take a new order now: active, and not paused by their
 * owner (Outlet.pausedUntil) — a paused shop's orders go to the next one.
 */
export const takingOrders = () => ({
  status: OUTLET_STATUSES.ACTIVE,
  OR: [{ pausedUntil: null }, { pausedUntil: { lte: new Date() } }],
});

/**
 * Resolve once per request: the header pill, the shop grid and the product
 * page all ask about the same pincode.
 */
export const resolveCoverage = cache(async function resolveCoverage(
  pincode: string,
  lat?: number,
  lng?: number
): Promise<Coverage> {
  const geo = await getPincodeGeo(pincode);
  const point =
    lat !== undefined && lng !== undefined
      ? { lat, lng }
      : geo
        ? { lat: geo.lat, lng: geo.lng }
        : null;
  const cell = point ? cellForPoint(point.lat, point.lng, DEFAULT_H3_RESOLUTION) : null;

  const [market, areas, couriers] = await Promise.all([
    prisma.market.findFirst({
      where: { isActive: true, pincodes: { has: pincode } },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, codEnabled: true },
    }),
    // Every area that might cover this point: by pincode, by H3 cell, or —
    // for areas whose coverage has not been generated yet — by radius below.
    prisma.serviceArea.findMany({
      where: {
        isActive: true,
        outlet: takingOrders(),
        OR: [
          { pincodes: { has: pincode } },
          ...(cell ? [{ h3Cells: { has: cell } }] : []),
          ...(point ? [{ h3Cells: { isEmpty: true }, radiusKm: { not: null } }] : []),
        ],
      },
      include: {
        outlet: {
          select: {
            id: true,
            slug: true,
            name: true,
            type: true,
            latitude: true,
            longitude: true,
            prepDays: true,
            codEnabled: true,
          },
        },
      },
    }),
    prisma.outlet.findMany({
      where: {
        type: OUTLET_TYPES.OWN,
        ...takingOrders(),
        courierEnabled: true,
      },
      orderBy: [{ courierEtaDaysMin: "asc" }, { id: "asc" }],
    }),
  ]);

  // Keep each outlet's best covering area; drop radius candidates the point
  // is actually outside of.
  const best = new Map<string, { ref: OutletRef; distance: number }>();
  for (const area of areas) {
    const covers =
      area.pincodes.includes(pincode) ||
      (cell !== null && area.h3Cells.includes(cell)) ||
      (point !== null &&
        area.h3Cells.length === 0 &&
        area.radiusKm !== null &&
        area.centerLat !== null &&
        area.centerLng !== null &&
        haversineKm({ lat: area.centerLat, lng: area.centerLng }, point) <= area.radiusKm);
    if (!covers) continue;

    const o = area.outlet;
    const ref: OutletRef = {
      id: o.id,
      slug: o.slug,
      name: o.name,
      type: o.type,
      etaDaysMin: area.etaDaysMin + o.prepDays,
      etaDaysMax: area.etaDaysMax + o.prepDays,
      codEnabled: o.codEnabled,
    };
    const distance =
      point && o.latitude !== null && o.longitude !== null
        ? haversineKm({ lat: o.latitude, lng: o.longitude }, point)
        : Number.POSITIVE_INFINITY;
    const seen = best.get(o.id);
    if (!seen || ref.etaDaysMin < seen.ref.etaDaysMin) best.set(o.id, { ref, distance });
  }

  // Nearest first; an exact tie breaks on id so the same data always ranks
  // the same way.
  const local = [...best.values()]
    .sort((a, b) => a.distance - b.distance || a.ref.id.localeCompare(b.ref.id))
    .map((b) => b.ref);

  const courier = couriers
    .filter((o) => !o.courierExcludedPrefixes.some((prefix) => pincode.startsWith(prefix)))
    .map((o) => ({
      id: o.id,
      slug: o.slug,
      name: o.name,
      type: o.type,
      etaDaysMin: o.courierEtaDaysMin + o.prepDays,
      etaDaysMax: o.courierEtaDaysMax + o.prepDays,
    }));

  return {
    pincode,
    market,
    local,
    courier,
    state: geo?.state ?? null,
    city: geo?.city ?? null,
  };
});

/**
 * For deliveries an operator may move: the other outlets that reach each
 * one's address, local first, as options for DeliveryOverride.
 */
export async function reassignOptions(
  deliveries: Array<{ id: string; outletId: string | null; order: { address: { pincode: string; latitude: number | null; longitude: number | null } | null } }>
): Promise<Map<string, Array<{ id: string; label: string }>>> {
  const options = new Map<string, Array<{ id: string; label: string }>>();
  for (const d of deliveries) {
    const a = d.order.address;
    if (!a) continue;
    const coverage = await resolveCoverage(a.pincode, a.latitude ?? undefined, a.longitude ?? undefined);
    options.set(d.id, [
      ...coverage.local.filter((o) => o.id !== d.outletId).map((o) => ({ id: o.id, label: `${o.name} (local)` })),
      ...coverage.courier
        .filter((o) => o.id !== d.outletId && !coverage.local.some((l) => l.id === o.id))
        .map((o) => ({ id: o.id, label: `${o.name} (courier)` })),
    ]);
  }
  return options;
}
