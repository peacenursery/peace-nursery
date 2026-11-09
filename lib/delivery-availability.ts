import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { bundleAvailability } from "@/lib/bundles";
import { isValidPincode, resolveCustomerLocation } from "@/lib/location";
import { coverageStatus, resolveCoverage, type Coverage, type OutletRef } from "@/lib/coverage";
import { marketPrices } from "@/lib/market-prices";
import { calculateDelivery, decimalToPaise, toRupees } from "@/lib/commerce";
import type { CommerceContext } from "@/lib/commerce";
import {
  DELIVERY_RESTRICTIONS,
  LISTING_STATUSES,
  OUTLET_STATUSES,
  OUTLET_TYPES,
  PRODUCT_KINDS,
  PRODUCT_STATUSES,
  formatArrival,
} from "@/lib/constants";

/**
 * What a customer at a pincode can buy (docs/MARKETPLACE_PLAN.md §9.1):
 *
 *   no pincode yet          → platform products a courier outlet ships
 *   inside outlet areas     → those outlets' products + platform products
 *                             they (or a courier outlet) can send
 *   outside every area      → platform products a courier outlet ships
 *   nobody reaches it       → nothing
 *
 * Every rule here keys off sellable stock: an APPROVED inventory row with
 * something available at an outlet that can actually reach the customer.
 */

function sellableAt(outletIds: string[]): Prisma.ProductVariantWhereInput {
  return {
    isActive: true,
    OR: [
      {
        inventory: {
          some: {
            outletId: { in: outletIds },
            listingStatus: LISTING_STATUSES.APPROVED,
            available: { gt: 0 },
          },
        },
      },
      // ponytail: a bundle holds no stock of its own, and "every component
      // sellable at one of these outlets" is not expressible as a Prisma
      // filter. Grids show active bundles wherever a source exists; the
      // product page and checkout check the real components. Precise
      // filtering needs a bundle-availability view if bundles multiply.
      { isBundle: true },
    ],
  };
}

/**
 * Coverage for a visitor who has not given a pincode: every courier outlet,
 * nothing local. Shows what could ship anywhere, at national prices.
 */
export async function nationalCoverage(): Promise<Coverage> {
  const couriers = await prisma.outlet.findMany({
    where: { type: OUTLET_TYPES.OWN, status: OUTLET_STATUSES.ACTIVE, courierEnabled: true },
    orderBy: [{ courierEtaDaysMin: "asc" }, { id: "asc" }],
  });
  return {
    pincode: "",
    market: null,
    local: [],
    courier: couriers.map((o) => ({
      id: o.id,
      slug: o.slug,
      name: o.name,
      type: o.type,
      etaDaysMin: o.courierEtaDaysMin + o.prepDays,
      etaDaysMax: o.courierEtaDaysMax + o.prepDays,
    })),
    state: null,
    city: null,
  };
}

/** Prisma filter for every product grid: published and buyable here. */
/** Everything one outlet sells right now: its own products plus platform stock it holds. */
export function outletCatalogueWhere(outletId: string): Prisma.ProductWhereInput {
  const at = sellableAt([outletId]);
  return {
    status: PRODUCT_STATUSES.PUBLISHED,
    OR: [
      { kind: PRODUCT_KINDS.OUTLET, ownerOutletId: outletId, variants: { some: at } },
      { kind: PRODUCT_KINDS.PLATFORM, variants: { some: at } },
    ],
  };
}

export function catalogueWhere(coverage: Coverage): Prisma.ProductWhereInput {
  const localIds = coverage.local.map((o) => o.id);
  const courierIds = coverage.courier.map((o) => o.id);

  const reachable: Prisma.ProductWhereInput[] = [];
  if (localIds.length > 0) {
    reachable.push(
      {
        kind: PRODUCT_KINDS.OUTLET,
        ownerOutletId: { in: localIds },
        variants: { some: sellableAt(localIds) },
      },
      { kind: PRODUCT_KINDS.PLATFORM, variants: { some: sellableAt(localIds) } }
    );
  }
  if (courierIds.length > 0) {
    reachable.push({
      kind: PRODUCT_KINDS.PLATFORM,
      deliveryRestriction: DELIVERY_RESTRICTIONS.NONE,
      variants: { some: sellableAt(courierIds) },
    });
  }

  // An empty OR matches nothing, which is the right answer for a pincode
  // nobody reaches.
  return { status: PRODUCT_STATUSES.PUBLISHED, OR: reachable };
}

export type DeliveryAvailability =
  | {
      available: true;
      /** "Arrives Thu 22 Oct" or a range. */
      arrival: string;
      etaDays: [number, number];
      byCourier: boolean;
      fee: number;
      freeAbove: number | null;
    }
  | { available: false; reason: string };

/**
 * The outlets, in preference order, that could send this product here: its
 * own outlet for an outlet product; local outlets then couriers for a
 * platform product (couriers only if it may travel by courier).
 */
export function candidateSources(
  product: { kind: string; ownerOutletId: string | null; deliveryRestriction: string },
  coverage: Coverage
): OutletRef[] {
  if (product.kind === PRODUCT_KINDS.OUTLET) {
    return coverage.local.filter((o) => o.id === product.ownerOutletId);
  }
  const courier =
    product.deliveryRestriction === DELIVERY_RESTRICTIONS.LOCAL_ONLY
      ? []
      : coverage.courier.filter((c) => !coverage.local.some((l) => l.id === c.id));
  return [...coverage.local, ...courier];
}

async function stockAt(
  variants: Array<{ id: string; isBundle: boolean }>,
  outletId: string
): Promise<number> {
  const plainIds = variants.filter((v) => !v.isBundle).map((v) => v.id);
  const plain = plainIds.length
    ? await prisma.inventory.aggregate({
        where: {
          variantId: { in: plainIds },
          outletId,
          listingStatus: LISTING_STATUSES.APPROVED,
        },
        _sum: { available: true },
      })
    : null;

  let total = plain?._sum.available ?? 0;
  for (const v of variants.filter((v) => v.isBundle)) {
    total += await bundleAvailability(v.id, outletId);
  }
  return total;
}

/**
 * Delivery fee for a single product, from the same DELIVERY_RULE engine the
 * cart uses, so the product page and the cart can never quote differently.
 */
async function feeFor(
  coverage: Coverage,
  source: OutletRef,
  byCourier: boolean,
  unitPricePaise: number
): Promise<{ fee: number; freeAbove: number | null }> {
  const context: CommerceContext = {
    cart: { items: [], subtotal: unitPricePaise, totalQuantity: 1 },
    location: {
      pincode: coverage.pincode,
      city: coverage.market?.name ?? coverage.city ?? undefined,
      state: coverage.state ?? undefined,
      region: coverage.state ?? undefined,
      marketId: coverage.market?.id,
      outletId: byCourier ? undefined : source.id,
    },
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

/** Can this product reach this pincode, when, and for what delivery fee? */
export async function checkDeliveryAvailability(
  productId: string,
  pincode: string
): Promise<DeliveryAvailability> {
  if (!isValidPincode(pincode)) {
    return { available: false, reason: "Enter a valid 6-digit pincode" };
  }

  const [product, coverage] = await Promise.all([
    prisma.product.findUnique({
      where: { id: productId },
      select: {
        kind: true,
        ownerOutletId: true,
        deliveryRestriction: true,
        status: true,
        ownerOutlet: { select: { name: true } },
        variants: {
          where: { isActive: true },
          select: { id: true, price: true, isBundle: true },
          orderBy: { sortOrder: "asc" },
        },
      },
    }),
    resolveCoverage(pincode),
  ]);

  if (!product || product.status !== PRODUCT_STATUSES.PUBLISHED || product.variants.length === 0) {
    return { available: false, reason: "This product is not currently available" };
  }

  if (coverage.local.length === 0 && coverage.courier.length === 0) {
    return { available: false, reason: `We don't deliver to ${pincode} yet` };
  }

  const sources = candidateSources(product, coverage);
  if (sources.length === 0) {
    if (product.kind === PRODUCT_KINDS.OUTLET) {
      return {
        available: false,
        reason: `${product.ownerOutlet?.name ?? "This nursery"} doesn't deliver to ${pincode}`,
      };
    }
    return { available: false, reason: `Delivered locally only — not available at ${pincode}` };
  }

  for (const source of sources) {
    if ((await stockAt(product.variants, source.id)) <= 0) continue;

    const byCourier = !coverage.local.some((l) => l.id === source.id);
    const first = product.variants[0];
    const price =
      (await marketPrices([first.id], coverage.market?.id)).get(first.id)?.price ?? first.price;
    const { fee, freeAbove } = await feeFor(coverage, source, byCourier, decimalToPaise(price));

    return {
      available: true,
      arrival: formatArrival(source.etaDaysMin, source.etaDaysMax),
      etaDays: [source.etaDaysMin, source.etaDaysMax],
      byCourier,
      fee,
      freeAbove,
    };
  }

  return { available: false, reason: "Out of stock near you" };
}

export type VisitorCatalogue = {
  /** Null until the visitor gives a pincode (cookie or default address). */
  pincode: string | null;
  coverage: Coverage;
  /** UNSET: no pincode yet, so the national courier catalogue is shown. */
  status: "UNSET" | "LOCAL" | "COURIER" | "NONE";
};

/**
 * Everything a storefront page needs to know about the visitor's location:
 * which coverage applies, and therefore which products, prices and outlets
 * they see. Memoised per request alongside resolveCoverage.
 */
export async function visitorCatalogue(): Promise<VisitorCatalogue> {
  const location = await resolveCustomerLocation();
  if (!location) {
    return { pincode: null, coverage: await nationalCoverage(), status: "UNSET" };
  }
  const coverage = await resolveCoverage(location.pincode, location.lat, location.lng);
  return { pincode: location.pincode, coverage, status: coverageStatus(coverage) };
}
