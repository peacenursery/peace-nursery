import { prisma } from "@/lib/prisma";
import { resolveServiceZone, getPincodeGeo, isValidPincode } from "@/lib/location";
import { travelMinutes } from "@/lib/maps";
import { calculateDelivery, decimalToPaise, toRupees } from "@/lib/commerce";
import type { CommerceContext } from "@/lib/commerce";
import { QUICK_ETA, STANDARD_ETA_DAYS, DELIVERY_TIMEZONE } from "@/lib/constants";
import type { ServiceZone } from "@/generated/prisma/client";

type GridZoneInput = Pick<
  ServiceZone,
  "quickEnabled" | "fulfilmentLocationId" | "operatingHours"
> | null;

type GridProductInput = {
  id: string;
  quickEnabled: boolean;
  variants: Array<{ id: string }>;
};

/**
 * Which of these products can genuinely show a "Quick" badge right now?
 * One batched query for the whole grid — a 24-product page must not cost
 * 24 inventory lookups. Mirrors the same gates `checkDeliveryAvailability`
 * applies to a single product: zone has Quick live, a fulfilment location,
 * we're inside operating hours, and the product has stock at that location.
 */
export async function resolveQuickBadgeAvailability(
  products: GridProductInput[],
  zone: GridZoneInput
): Promise<Set<string>> {
  if (!zone || !zone.quickEnabled || !zone.fulfilmentLocationId) {
    return new Set();
  }
  if (!isWithinOperatingHours(zone.operatingHours)) {
    return new Set();
  }

  const eligible = products.filter(
    (p) => p.quickEnabled && p.variants.length > 0
  );
  if (eligible.length === 0) return new Set();

  const variantToProduct = new Map<string, string>();
  for (const p of eligible) {
    for (const v of p.variants) {
      variantToProduct.set(v.id, p.id);
    }
  }

  const stock = await prisma.inventory.groupBy({
    by: ["variantId"],
    where: {
      variantId: { in: Array.from(variantToProduct.keys()) },
      fulfilmentLocationId: zone.fulfilmentLocationId,
      // Filter on the variant here rather than trusting the caller's query
      // to have done it. The single-product path uses `isActive: true`, and
      // the grid pages were passing whatever variants their own product
      // query returned — so a disabled variant's stock could light up a
      // badge the product page would refuse. Enforcing it in the shared
      // query keeps the two paths honest regardless of the caller.
      variant: { isActive: true },
    },
    _sum: { available: true },
  });

  const live = new Set<string>();
  for (const row of stock) {
    if ((row._sum.available ?? 0) <= 0) continue;
    const productId = variantToProduct.get(row.variantId);
    if (productId) live.add(productId);
  }
  return live;
}

export type ModeAvailability =
  | {
      available: true;
      eta: string;
      etaMinutes?: number;
      etaDays?: [number, number];
      fee: number;
      freeAbove: number | null;
      estimated?: boolean;
    }
  | { available: false; reason: string };

export type DeliveryAvailability = {
  zone: { id: string; name: string } | null;
  standard: ModeAvailability;
  quick: ModeAvailability;
};

/**
 * Parse "9:00 AM - 7:00 PM" and decide whether `now` falls inside it,
 * evaluated in IST regardless of where the server runs.
 * An unparseable or absent value means "always open" — an operator who has
 * not set hours should not have Quick silently switched off.
 */
export function isWithinOperatingHours(
  hours: string | null,
  now: Date = new Date()
): boolean {
  if (!hours) return true;

  const match = hours.match(
    /(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i
  );
  if (!match) return true;

  const to24 = (hour: string, meridiem: string): number => {
    let h = Number(hour) % 12;
    if (meridiem.toUpperCase() === "PM") h += 12;
    return h;
  };

  const openMinutes = to24(match[1], match[3]) * 60 + Number(match[2]);
  const closeMinutes = to24(match[4], match[6]) * 60 + Number(match[5]);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DELIVERY_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const nowMinutes = hour * 60 + minute;

  return closeMinutes > openMinutes
    ? nowMinutes >= openMinutes && nowMinutes < closeMinutes
    : nowMinutes >= openMinutes || nowMinutes < closeMinutes; // window crosses midnight
}

function roundToFive(minutes: number): number {
  return Math.ceil(minutes / 5) * 5;
}

/**
 * Quick ETA. Travel time comes from Distance Matrix; when that is
 * unavailable the result is flagged `estimated` so the UI can say so rather
 * than presenting a fabricated precise figure (Design_System_Guide §13).
 */
async function quickEta(
  zone: ServiceZone & {
    fulfilmentLocation: { latitude: number | null; longitude: number | null } | null;
  },
  customer: { lat: number; lng: number } | null,
  itemCount: number
): Promise<{ minutes: number; label: string; estimated: boolean }> {
  const base =
    (itemCount * QUICK_ETA.PICK_SECONDS_PER_ITEM) / 60 +
    QUICK_ETA.PACK_MINUTES +
    QUICK_ETA.RIDER_ASSIGN_MINUTES +
    QUICK_ETA.BUFFER_MINUTES;

  const origin =
    zone.fulfilmentLocation?.latitude != null &&
    zone.fulfilmentLocation?.longitude != null
      ? { lat: zone.fulfilmentLocation.latitude, lng: zone.fulfilmentLocation.longitude }
      : null;

  let travel: number | null = null;
  if (origin && customer) {
    travel = await travelMinutes(origin, customer);
  }

  const estimated = travel === null;
  const total = roundToFive(base + (travel ?? QUICK_ETA.FALLBACK_TRAVEL_MINUTES));

  return {
    minutes: total,
    label: estimated ? `about ${total}–${total + 15} min` : `${total}–${total + 5} min`,
    estimated,
  };
}

/**
 * Delivery fee for a single product, from the same DELIVERY_RULE engine the
 * cart uses. Reading ServiceZone.deliveryFee directly would create a second
 * fee code path that drifts from the rules admins actually edit.
 */
async function feeForMode(
  mode: "STANDARD" | "QUICK",
  zone: ServiceZone | null,
  pincode: string,
  unitPricePaise: number
): Promise<{ fee: number; freeAbove: number | null }> {
  const context: CommerceContext = {
    cart: {
      items: [],
      subtotal: unitPricePaise,
      totalQuantity: 1,
      commerceMode: mode,
    },
    location: {
      pincode,
      city: zone?.city,
      region: zone?.region ?? undefined,
      serviceZoneId: zone?.id,
      fulfilmentLocationId: zone?.fulfilmentLocationId ?? undefined,
    },
    commerceMode: mode,
    dateTime: new Date(),
  };

  const result = await calculateDelivery(context, unitPricePaise);

  return {
    fee: toRupees(result.finalDeliveryFee),
    freeAbove:
      result.freeDeliveryThreshold !== undefined
        ? toRupees(result.freeDeliveryThreshold)
        : null,
  };
}

/**
 * Can this product reach this pincode, in which mode, how fast, at what fee?
 */
export async function checkDeliveryAvailability(
  productId: string,
  pincode: string
): Promise<DeliveryAvailability> {
  if (!isValidPincode(pincode)) {
    const reason = "Enter a valid 6-digit pincode";
    return {
      zone: null,
      standard: { available: false, reason },
      quick: { available: false, reason },
    };
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      standardEnabled: true,
      quickEnabled: true,
      variants: { where: { isActive: true }, select: { id: true, price: true } },
    },
  });

  if (!product || product.variants.length === 0) {
    const reason = "This product is not currently available";
    return {
      zone: null,
      standard: { available: false, reason },
      quick: { available: false, reason },
    };
  }

  const variantIds = product.variants.map((v) => v.id);
  const unitPricePaise = decimalToPaise(product.variants[0].price);

  const geo = await getPincodeGeo(pincode);
  const zoneMatch = await resolveServiceZone(
    pincode,
    geo?.lat ?? undefined,
    geo?.lng ?? undefined
  );

  const zone = zoneMatch
    ? await prisma.serviceZone.findUnique({
        where: { id: zoneMatch.id },
        include: {
          fulfilmentLocation: {
            select: { id: true, latitude: true, longitude: true },
          },
        },
      })
    : null;

  // ─── Standard ───────────────────────────────
  let standard: ModeAvailability;
  if (!product.standardEnabled) {
    standard = { available: false, reason: "Not available for standard delivery" };
  } else {
    const anyStock = await prisma.inventory.aggregate({
      where: { variantId: { in: variantIds } },
      _sum: { available: true },
    });

    if ((anyStock._sum.available ?? 0) <= 0) {
      standard = { available: false, reason: "Out of stock" };
    } else {
      const { fee, freeAbove } = await feeForMode("STANDARD", zone, pincode, unitPricePaise);
      const min = zone?.standardEtaDaysMin ?? STANDARD_ETA_DAYS.MIN;
      const max = zone?.standardEtaDaysMax ?? STANDARD_ETA_DAYS.MAX;
      standard = {
        available: true,
        eta: `${min}–${max} days`,
        etaDays: [min, max],
        fee,
        freeAbove,
      };
    }
  }

  // ─── Quick ──────────────────────────────────
  let quick: ModeAvailability;
  if (!product.quickEnabled) {
    quick = { available: false, reason: "Not available for Quick delivery" };
  } else if (!zone) {
    // No service zone covers this pincode at all.
    quick = { available: false, reason: "We don't deliver here yet" };
  } else if (!zone.quickEnabled) {
    // The area is served, but Quick has not been switched on for it.
    quick = {
      available: false,
      reason: `Quick isn't live in ${zone.city} yet`,
    };
  } else if (!zone.fulfilmentLocationId) {
    // Quick is switched on but the zone has no store linked to pick from —
    // an operator misconfiguration, not something the customer did. Keep the
    // customer-facing wording neutral, but make it findable in the logs so
    // it does not sit silently looking like ordinary unavailability.
    console.warn(
      `[availability] zone ${zone.id} (${zone.name}) has quickEnabled but no fulfilmentLocationId`
    );
    quick = { available: false, reason: "Quick isn't available here right now" };
  } else if (!isWithinOperatingHours(zone.operatingHours)) {
    quick = {
      available: false,
      reason: `Quick delivers ${zone.operatingHours}`,
    };
  } else {
    const localStock = await prisma.inventory.aggregate({
      where: {
        variantId: { in: variantIds },
        fulfilmentLocationId: zone.fulfilmentLocationId,
      },
      _sum: { available: true },
    });

    if ((localStock._sum.available ?? 0) <= 0) {
      quick = { available: false, reason: "Out of stock near you" };
    } else {
      const customerPoint = geo ? { lat: geo.lat, lng: geo.lng } : null;
      const eta = await quickEta(zone, customerPoint, 1);
      const { fee, freeAbove } = await feeForMode("QUICK", zone, pincode, unitPricePaise);
      quick = {
        available: true,
        eta: eta.label,
        etaMinutes: eta.minutes,
        fee,
        freeAbove,
        estimated: eta.estimated,
      };
    }
  }

  return {
    zone: zone ? { id: zone.id, name: zone.name } : null,
    standard,
    quick,
  };
}
