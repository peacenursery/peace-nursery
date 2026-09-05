import { prisma } from "@/lib/prisma";
import { bundleAvailability } from "@/lib/bundles";
import { resolveServiceZone, getPincodeGeo, isValidPincode } from "@/lib/location";

import { calculateDelivery, decimalToPaise, toRupees } from "@/lib/commerce";
import type { CommerceContext } from "@/lib/commerce";
import {
  QUICK_ETA_DEFAULT_MINUTES,
  formatQuickEta,
  STANDARD_ETA_DAYS,
  DELIVERY_TIMEZONE,
} from "@/lib/constants";
import type { ServiceZone } from "@/generated/prisma/client";

type GridZoneInput = Pick<
  ServiceZone,
  "id" | "quickEnabled" | "fulfilmentLocationId" | "operatingHours"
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

  const candidates = products.filter(
    (p) => p.quickEnabled && p.variants.length > 0
  );
  if (candidates.length === 0) return new Set();

  // quickEnabled is only the master switch — a product also has to be in this
  // zone's assortment (ProductQuickZone). Without this check a product would
  // show as Quick in every zone, which is exactly what the assortment model
  // replaced.
  const assorted = await prisma.productQuickZone.findMany({
    where: {
      serviceZoneId: zone.id,
      productId: { in: candidates.map((p) => p.id) },
    },
    select: { productId: true },
  });
  const assortedIds = new Set(assorted.map((a) => a.productId));

  const eligible = candidates.filter((p) => assortedIds.has(p.id));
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


/**
 * Quick ETA: a flat per-zone preset the operator configures, falling back to
 * the global default.
 *
 * Deliberately not computed. A previous version summed picking, packing,
 * rider assignment and a Distance Matrix travel time — a paid external call
 * on the product-page path, producing precision finer than the range shown,
 * and leaving Quick ETAs dead whenever the Maps key was missing. What a
 * customer needs is the promise the business intends to keep, which is an
 * operational decision, not a routing calculation.
 */
function quickEta(zone: ServiceZone): { minutes: number; label: string } {
  const minutes = zone.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES;
  return { minutes, label: formatQuickEta(minutes) };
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
      variants: {
        where: { isActive: true },
        select: { id: true, price: true, isBundle: true },
      },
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

  // A bundle holds no inventory of its own, so an Inventory aggregate over
  // its variant ids returns 0 and the product would always read as out of
  // stock. Its real availability is what its components can build.
  const bundleVariantIds = product.variants
    .filter((v) => v.isBundle)
    .map((v) => v.id);
  const plainVariantIds = variantIds.filter(
    (id) => !bundleVariantIds.includes(id)
  );

  async function stockFor(locationId?: string): Promise<number> {
    const plain =
      plainVariantIds.length > 0
        ? await prisma.inventory.aggregate({
            where: {
              variantId: { in: plainVariantIds },
              ...(locationId ? { fulfilmentLocationId: locationId } : {}),
            },
            _sum: { available: true },
          })
        : null;

    let total = plain?._sum.available ?? 0;
    for (const id of bundleVariantIds) {
      total += await bundleAvailability(id, locationId);
    }
    return total;
  }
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
    if ((await stockFor()) <= 0) {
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
  } else if (
    // Assortment: quickEnabled says "sell via Quick at all", these rows say
    // where. A zone that does not stock it is a different answer from a zone
    // where it is merely out of stock, so it gets its own reason.
    (await prisma.productQuickZone.count({
      where: { productId: product.id, serviceZoneId: zone.id },
    })) === 0
  ) {
    quick = { available: false, reason: "Not stocked for Quick in your area" };
  } else if (!isWithinOperatingHours(zone.operatingHours)) {
    quick = {
      available: false,
      reason: `Quick delivers ${zone.operatingHours}`,
    };
  } else {
    if ((await stockFor(zone.fulfilmentLocationId)) <= 0) {
      quick = { available: false, reason: "Out of stock near you" };
    } else {
      const eta = quickEta(zone);
      const { fee, freeAbove } = await feeForMode("QUICK", zone, pincode, unitPricePaise);
      quick = {
        available: true,
        eta: eta.label,
        etaMinutes: eta.minutes,
        fee,
        freeAbove,
      };
    }
  }

  return {
    zone: zone ? { id: zone.id, name: zone.name } : null,
    standard,
    quick,
  };
}
