import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { bundleAvailability } from "@/lib/bundles";
import { sellableStock } from "@/lib/outlet-products";
import { isValidPincode, resolveCustomerLocation } from "@/lib/location";
import {
  coverageStatus,
  resolveCoverage,
  sourceOutletIds,
  takingOrders,
  type Coverage,
  type OutletRef,
} from "@/lib/coverage";
import { marketPrices } from "@/lib/market-prices";
import { calculateDelivery, decimalToPaise, toRupees } from "@/lib/commerce";
import type { CommerceContext } from "@/lib/commerce";
import {
  DELIVERY_RESTRICTIONS,
  GATEWAY_FEE_RATE,
  MIN_CONTRIBUTION_MARGIN_RUPEES,
  OUTLET_TYPES,
  PRODUCT_KINDS,
  SOLD_ONLINE,
  soldOnline,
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
 * something available at an outlet that can actually reach the customer, and
 * that route() would actually send from (the margin check below).
 */

/**
 * Is a partner's supply price still worth routing a platform line to? (plan
 * §5) Only a platform product a PARTNER sells on supply price can be priced
 * below its cost: on commission the margin is the commission itself, and our
 * own outlets have no supply price. The grids, the product page and route()
 * all ask this, so a size never shows in stock and then fails in the cart.
 */
export function supplyPriceViable(
  product: { kind: string; commissionPercent?: unknown },
  row: { outletType: string; supplyPrice: unknown },
  unitPricePaise: number
): boolean {
  if (
    product.kind !== PRODUCT_KINDS.PLATFORM ||
    row.outletType !== OUTLET_TYPES.PARTNER ||
    product.commissionPercent != null ||
    row.supplyPrice == null ||
    // A free replacement (replaceLines) has no sale to protect: it goes
    // wherever the stock is.
    unitPricePaise === 0
  ) {
    return true;
  }
  const price = unitPricePaise / 100;
  return price - Number(row.supplyPrice) - price * GATEWAY_FEE_RATE >= MIN_CONTRIBUTION_MARGIN_RUPEES;
}

/** The least a partner paid this supply price can charge for it in the shop, in whole rupees. */
export const lowestShopPrice = (supplyPrice: number) => Math.ceil((supplyPrice + MIN_CONTRIBUTION_MARGIN_RUPEES) / (1 - GATEWAY_FEE_RATE));

/**
 * What a Prisma filter can't say about stock at these outlets: partner rows
 * priced below margin at this market's price, and the outlets that can build
 * each bundle (enough of every component at one outlet, as route() needs).
 * Memoised per request: a page asks once per coverage.
 */
const stockFacts = cache(async function stockFacts(
  outletKey: string,
  marketId: string
): Promise<{ belowMargin: string[]; bundleOutlets: Map<string, Set<string>> }> {
  const outletIds = outletKey ? outletKey.split(",") : [];
  if (outletIds.length === 0) return { belowMargin: [], bundleOutlets: new Map() };

  const [partnerRows, bundles] = await Promise.all([
    prisma.inventory.findMany({
      where: {
        outletId: { in: outletIds },
        available: { gt: 0 },
        supplyPrice: { not: null },
        outlet: { type: OUTLET_TYPES.PARTNER },
        variant: { product: { kind: PRODUCT_KINDS.PLATFORM, commissionPercent: null } },
        ...sellableStock(),
      },
      select: { id: true, variantId: true, supplyPrice: true, variant: { select: { price: true } } },
    }),
    // ponytail: every active bundle, platform-wide; fine while bundles are a
    // handful. Scope by outlet if they multiply.
    prisma.productVariant.findMany({
      where: { isBundle: true, isActive: true },
      select: { id: true, bundleComponents: { select: { componentVariantId: true, quantity: true } } },
    }),
  ]);

  const [prices, componentStock] = await Promise.all([
    marketPrices([...new Set(partnerRows.map((r) => r.variantId))], marketId || null),
    bundles.length
      ? prisma.inventory.findMany({
          where: {
            variantId: { in: bundles.flatMap((b) => b.bundleComponents.map((c) => c.componentVariantId)) },
            outletId: { in: outletIds },
            ...sellableStock(),
          },
          select: { variantId: true, outletId: true, available: true },
        })
      : [],
  ]);

  const belowMargin = partnerRows
    .filter(
      (r) =>
        !supplyPriceViable(
          { kind: PRODUCT_KINDS.PLATFORM },
          { outletType: OUTLET_TYPES.PARTNER, supplyPrice: r.supplyPrice },
          decimalToPaise(prices.get(r.variantId)?.price ?? r.variant.price)
        )
    )
    .map((r) => r.id);

  // Same rule as bundleAvailability(): at least one real component, and
  // enough of every one at the same outlet.
  const bundleOutlets = new Map<string, Set<string>>();
  for (const b of bundles) {
    const parts = b.bundleComponents.filter((c) => c.quantity > 0);
    if (parts.length === 0) continue;
    const at = outletIds.filter((outletId) =>
      parts.every((c) =>
        componentStock.some(
          (s) => s.variantId === c.componentVariantId && s.outletId === outletId && s.available >= c.quantity
        )
      )
    );
    if (at.length > 0) bundleOutlets.set(b.id, new Set(at));
  }
  return { belowMargin, bundleOutlets };
});

type StockFacts = Awaited<ReturnType<typeof stockFacts>>;

function sellableAt(outletIds: string[], facts: StockFacts): Prisma.ProductVariantWhereInput {
  return {
    isActive: true,
    OR: [
      {
        isBundle: false,
        inventory: {
          some: {
            outletId: { in: outletIds },
            available: { gt: 0 },
            ...sellableStock(),
            ...(facts.belowMargin.length > 0 ? { id: { notIn: facts.belowMargin } } : {}),
          },
        },
      },
      {
        id: {
          in: [...facts.bundleOutlets]
            .filter(([, at]) => outletIds.some((id) => at.has(id)))
            .map(([id]) => id),
        },
      },
    ],
  };
}

/**
 * Coverage for a visitor who has not given a pincode: every courier outlet
 * taking orders, nothing local. Shows what could ship anywhere, at national
 * prices.
 */
export async function nationalCoverage(): Promise<Coverage> {
  const couriers = await prisma.outlet.findMany({
    where: { type: OUTLET_TYPES.OWN, ...takingOrders(), courierEnabled: true },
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

/**
 * The sizes a visitor with this coverage can buy: on sale, published, and
 * sellable at an outlet that may send that product here. getProducts() lists
 * the products with one and shows only those sizes, so a card's "from" price
 * is a size that's actually in stock.
 */
export async function catalogueVariants(coverage: Coverage): Promise<Prisma.ProductVariantWhereInput> {
  const localIds = coverage.local.map((o) => o.id);
  const courierIds = coverage.courier.map((o) => o.id);
  const facts = await stockFacts(sourceOutletIds(coverage).sort().join(","), coverage.market?.id ?? "");

  const reachable: Prisma.ProductVariantWhereInput[] = [];
  if (localIds.length > 0) {
    reachable.push(
      {
        AND: [
          { product: { ...SOLD_ONLINE, kind: PRODUCT_KINDS.OUTLET, ownerOutletId: { in: localIds } } },
          sellableAt(localIds, facts),
        ],
      },
      { AND: [{ product: { ...SOLD_ONLINE, kind: PRODUCT_KINDS.PLATFORM } }, sellableAt(localIds, facts)] }
    );
  }
  if (courierIds.length > 0) {
    reachable.push({
      AND: [
        { product: { ...SOLD_ONLINE, kind: PRODUCT_KINDS.PLATFORM, deliveryRestriction: DELIVERY_RESTRICTIONS.NONE } },
        sellableAt(courierIds, facts),
      ],
    });
  }

  // An empty OR matches nothing, which is the right answer for a pincode
  // nobody reaches.
  return { OR: reachable };
}

/** Everything one outlet sells right now, at national prices: its own products plus platform stock it holds. */
export async function outletCatalogueVariants(outletId: string): Promise<Prisma.ProductVariantWhereInput> {
  const facts = await stockFacts(outletId, "");
  return {
    AND: [
      {
        product: {
          ...SOLD_ONLINE,
          OR: [{ kind: PRODUCT_KINDS.OUTLET, ownerOutletId: outletId }, { kind: PRODUCT_KINDS.PLATFORM }],
        },
      },
      sellableAt([outletId], facts),
    ],
  };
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

type StockProduct = { kind: string; commissionPercent?: unknown };
type StockVariant = { id: string; isBundle: boolean; /** What the customer pays, rupees. */ price: unknown };
export type StockLevel = { available: number; threshold: number };

/**
 * How many of each variant each source could send on its own, counting only
 * rows route() would use (sellable, and above margin at this price). Bundles
 * are built from one outlet's components.
 */
async function stockBySource(
  product: StockProduct,
  variants: StockVariant[],
  sourceIds: string[]
): Promise<Map<string, Map<string, StockLevel>>> {
  const out = new Map(variants.map((v) => [v.id, new Map<string, StockLevel>()]));
  const plain = variants.filter((v) => !v.isBundle);
  const rows =
    plain.length > 0 && sourceIds.length > 0
      ? await prisma.inventory.findMany({
          where: {
            variantId: { in: plain.map((v) => v.id) },
            outletId: { in: sourceIds },
            available: { gt: 0 },
            ...sellableStock(),
          },
          select: {
            variantId: true,
            outletId: true,
            available: true,
            lowStockThreshold: true,
            supplyPrice: true,
            outlet: { select: { type: true } },
          },
        })
      : [];

  const priceOf = new Map(variants.map((v) => [v.id, decimalToPaise(v.price)]));
  for (const r of rows) {
    if (!supplyPriceViable(product, { outletType: r.outlet.type, supplyPrice: r.supplyPrice }, priceOf.get(r.variantId)!)) {
      continue;
    }
    out.get(r.variantId)!.set(r.outletId, { available: r.available, threshold: r.lowStockThreshold });
  }
  for (const v of variants.filter((v) => v.isBundle)) {
    for (const outletId of sourceIds) {
      const n = await bundleAvailability(v.id, outletId);
      if (n > 0) out.get(v.id)!.set(outletId, { available: n, threshold: 0 });
    }
  }
  return out;
}

/**
 * Per variant, the most one outlet here can send — route() fills each line
 * from a single outlet, so stock spread over several can't be summed.
 * `variants` carry the visitor's (market) price.
 */
export async function variantStockHere(
  product: StockProduct & { ownerOutletId: string | null; deliveryRestriction: string },
  variants: StockVariant[],
  coverage: Coverage
): Promise<Record<string, StockLevel>> {
  const sources = candidateSources(product, coverage).map((o) => o.id);
  const bySource = await stockBySource(product, variants, sources);
  return Object.fromEntries(
    variants.map((v) => [
      v.id,
      [...bySource.get(v.id)!.values()].reduce<StockLevel>(
        (best, s) => (s.available > best.available ? s : best),
        { available: 0, threshold: 0 }
      ),
    ])
  );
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

/**
 * Can this product reach this pincode, when, and for what delivery fee? With
 * a variant, answers for that size alone, at its price.
 */
export async function checkDeliveryAvailability(
  productId: string,
  pincode: string,
  variantId?: string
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
        commissionPercent: true,
        status: true,
        sellChannel: true,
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

  const variants = product?.variants.filter((v) => !variantId || v.id === variantId) ?? [];
  if (!product || !soldOnline(product) || variants.length === 0) {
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

  const prices = await marketPrices(variants.map((v) => v.id), coverage.market?.id);
  const priced = variants.map((v) => ({ ...v, price: prices.get(v.id)?.price ?? v.price }));
  const stock = await stockBySource(product, priced, sources.map((o) => o.id));

  for (const source of sources) {
    const variant = priced.find((v) => stock.get(v.id)!.has(source.id));
    if (!variant) continue;

    const byCourier = !coverage.local.some((l) => l.id === source.id);
    const { fee, freeAbove } = await feeFor(coverage, source, byCourier, decimalToPaise(variant.price));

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
