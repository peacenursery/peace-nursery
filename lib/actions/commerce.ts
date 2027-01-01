"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  calculateCheckout,
  checkoutResultToRupees,
  calculatePrice,
  getEligibleCoupons as getEligibleCouponsFromEngine,
  decimalToPaise,
  resolveLocationContext,
} from "@/lib/commerce";
import type { CommerceContext, CartItemContext, CheckoutResult } from "@/lib/commerce";
import { resolveCustomerLocation } from "@/lib/location";
import {
  CART_ITEMS_INCLUDE,
  buyLines,
  cartRouteLines,
  deliveryGroupsFor,
  toCartItemContexts,
} from "@/lib/cart-context";
import { resolveCoverage, type Coverage } from "@/lib/coverage";
import { codAllowed, noCodVariants, route, type RoutePlan } from "@/lib/routing";
import { PRODUCT_KINDS, formatArrival } from "@/lib/constants";
import { marketPrices } from "@/lib/market-prices";
import { evaluateUserSegments } from "@/lib/segments";
import { clientKey, rateLimit, userKey } from "@/lib/rate-limit";
import { checkDeliveryAvailability, type DeliveryAvailability } from "@/lib/delivery-availability";
import {
  splitCouponCodes,
  parseApplyCoupon,
  cartLinesSchema,
  cartTotalForAddressSchema,
  cartTotalQuerySchema,
  productPriceQuerySchema,
} from "@/lib/validation/checkout";
import { idSchema, parseOrError, parseOrThrow, pincodeSchema } from "@/lib/validation";
import { UserError } from "@/lib/user-error";

/**
 * Generous enough that a customer trying a few codes from an email never
 * notices, tight enough that enumeration is pointless.
 */
const COUPON_ATTEMPT_LIMIT = 15;
const COUPON_ATTEMPT_WINDOW_MS = 60_000;

/**
 * Every quote that carries a code is a coupon guess, whichever action asked
 * for it — applyCoupon was throttled but calculateCartTotal and
 * /api/commerce/calculate took any code freely. Re-quoting the SAME code
 * (the cart re-prices on every quantity change) doesn't count; a new code
 * does. ponytail: per-process memory like lib/rate-limit.ts; move both to
 * Redis when running more than one instance.
 */
const lastCodeTried = new Map<string, string>();
function allowCouponTry(who: string, code: string): boolean {
  if (lastCodeTried.get(who) === code) return true;
  if (!rateLimit(`applyCoupon:${who}`, COUPON_ATTEMPT_LIMIT, COUPON_ATTEMPT_WINDOW_MS)) return false;
  if (lastCodeTried.size > 10_000) lastCodeTried.clear();
  lastCodeTried.set(who, code);
  return true;
}

/** How the cart will arrive, for the cart and checkout to show (plan §6.3). */
export type CartPlan = {
  pincode: string;
  deliveries: Array<{
    key: string;
    /** The outlet's name when it sells something here itself; null = Peace Nursery. */
    sellerName: string | null;
    arrival: string;
    byCourier: boolean;
    fee: number;
    amountToFreeDelivery?: number;
    variantIds: string[];
  }>;
  /** Lines nobody can send to this pincode. The order can't be placed with them. */
  unavailable: Array<{ variantId: string; reason: string }>;
  /** Cash on delivery can be chosen for this cart and address. */
  codAvailable: boolean;
  /** Products whose nursery doesn't take cash for them — why COD isn't offered. */
  codBlockedBy: string[];
};

export type CartQuote = CheckoutResult & { plan: CartPlan | null };

type Built = {
  context: CommerceContext;
  plan: RoutePlan | null;
  coverage: Coverage | null;
  pincode: string | null;
  kindOf: Map<string, string>;
  nameOf: Map<string, string>;
};

/**
 * No user has this id. A visitor is quoted as a new customer, so first-order
 * offers show in their cart; checkout quotes again once they've signed in.
 */
const GUEST_ID = "guest";

async function buildCommerceContext(
  couponCode?: string,
  addressId?: string,
  redeemPoints?: number,
  /** "Buy now" or a visitor's cart (lib/cart-lines.ts): quote these lines. */
  buy?: string
): Promise<Built | null> {
  const userId = (await auth())?.user?.id ?? null;
  if (!userId && !buy) return null;
  // Saved addresses belong to an account.
  if (addressId && !userId) return null;

  if (couponCode && !allowCouponTry(userId ? userKey(userId) : await clientKey(), couponCode.trim().toUpperCase())) {
    throw new UserError("Too many coupon attempts — please try again in a minute");
  }

  // When an addressId is given (checkout, once a shipping address is
  // selected) resolve location from THAT ADDRESS — mirroring createOrder
  // (lib/actions/orders.ts) so the quote shown here is the quote that will
  // actually be charged. Otherwise (cart page, or checkout before any
  // address is selected) fall back to the browsing cookie — there is no
  // destination yet, so the cookie's approximation is the best we have.
  const resolvePoint = async () => {
    if (addressId) {
      // Scope by userId, not just id — see the IDOR note in createOrder.
      const address = await prisma.address.findFirst({
        where: { id: addressId, userId: userId! },
      });
      return address
        ? {
            pincode: address.pincode,
            lat: address.latitude ?? undefined,
            lng: address.longitude ?? undefined,
          }
        : null;
    }
    return resolveCustomerLocation();
  };
  const resolveLocation = async () => {
    const point = await resolvePoint();
    if (!point) return { point: null, location: undefined, coverage: null };
    const [location, coverage] = await Promise.all([
      resolveLocationContext(point.pincode, point.lat, point.lng),
      resolveCoverage(point.pincode, point.lat, point.lng),
    ]);
    return { point, location, coverage };
  };

  // The cart, the customer, their segments and the delivery location are four
  // independent reads. They were awaited one after another — roughly a dozen
  // queries in a single chain — which is what made /cart and /checkout slow.
  // Run together, the wall time is the slowest of them, not the sum.
  const [lines, orderCount, segments, { point, location, coverage }] = await Promise.all([
    buy
      ? buyLines(buy)
      : prisma.cart
          .findUnique({ where: { userId: userId! }, include: { items: { include: CART_ITEMS_INCLUDE } } })
          .then((cart) => cart?.items ?? []),
    userId ? prisma.order.count({ where: { userId } }) : 0,
    // Segment membership drives `user.segments` conditions in the rule engine.
    // This was hardcoded to [], so every segment-targeted rule matched nothing.
    evaluateUserSegments(userId ?? GUEST_ID),
    resolveLocation(),
  ]);

  if (lines.length === 0) return null;

  const allItems = await toCartItemContexts(lines, location?.marketId);
  // With a pincode the router splits the cart into the deliveries the order
  // will really have, each with its own fee; without one there is one fee.
  const plan = coverage ? await route(cartRouteLines(lines, allItems), coverage) : null;
  // A line nobody can send here isn't part of what would be paid for: it is
  // shown apart, out of the totals, and blocks checkout until it's removed.
  const undeliverable = new Set(plan?.unavailable.map((u) => u.variantId));
  const cartItems = allItems.filter((item) => !undeliverable.has(item.variantId));

  const subtotal = cartItems.reduce(
    (sum, item) => sum + item.basePrice * item.quantity,
    0
  );

  const context: CommerceContext = {
    user: {
      id: userId ?? GUEST_ID,
      isNew: orderCount === 0,
      orderCount,
      isFirstOrder: orderCount === 0,
      segments,
    },
    cart: {
      items: cartItems,
      subtotal,
      totalQuantity: cartItems.reduce((sum, i) => sum + i.quantity, 0),
    },
    location,
    dateTime: new Date(),
    ...splitCouponCodes(couponCode),
    redeemPoints,
    ...(plan && plan.groups.length > 0 ? { deliveryGroups: deliveryGroupsFor(plan) } : {}),
  };
  return {
    context,
    plan,
    coverage,
    pincode: point?.pincode ?? null,
    kindOf: new Map(lines.map((i) => [i.variantId, i.variant.product.kind])),
    nameOf: new Map(lines.map((i) => [i.variantId, i.variant.product.name])),
  };
}

/** The engine's result in rupees, with the deliveries described for people. */
async function quote(built: Built): Promise<CartQuote> {
  const result = checkoutResultToRupees(await calculateCheckout(built.context));
  const { plan, coverage, pincode, kindOf, nameOf } = built;
  return {
    ...result,
    plan:
      plan && pincode
        ? {
            pincode,
            deliveries: plan.groups.map((g) => {
              const fee = result.deliveries?.find((d) => d.key === g.outlet.id);
              return {
                key: g.outlet.id,
                sellerName: g.variantIds.some((id) => kindOf.get(id) === PRODUCT_KINDS.OUTLET)
                  ? g.outlet.name
                  : null,
                arrival: formatArrival(g.outlet.etaDaysMin, g.outlet.etaDaysMax),
                byCourier: g.mode === "COURIER",
                fee: fee?.fee ?? 0,
                amountToFreeDelivery: fee?.amountToFreeDelivery,
                variantIds: g.variantIds,
              };
            }),
            unavailable: plan.unavailable.map((u) => ({ variantId: u.variantId, reason: u.reason })),
            codAvailable: !!coverage && codAllowed(coverage, plan, result.grandTotal),
            codBlockedBy: noCodVariants(plan).map((id) => nameOf.get(id) ?? "This product"),
          }
        : null,
  };
}

export async function calculateCartTotal(
  couponCode?: string,
  redeemPoints?: number,
  buy?: string
): Promise<CartQuote | null> {
  const parsed = parseOrThrow(cartTotalQuerySchema, { couponCode, redeemPoints, buy });
  const built = await buildCommerceContext(
    parsed.couponCode,
    undefined,
    parsed.redeemPoints,
    parsed.buy
  );
  return built ? quote(built) : null;
}

/**
 * Same pipeline as calculateCartTotal, but location-resolved from an
 * explicit shipping address instead of the pn_location cookie (spec C2).
 * Checkout must call this — not calculateCartTotal — once a shipping
 * address is selected, so the fee shown is the fee createOrder will charge.
 */
export async function calculateCartTotalForAddress(
  addressId: string,
  couponCode?: string,
  redeemPoints?: number,
  buy?: string
): Promise<CartQuote | null> {
  const parsed = parseOrThrow(cartTotalForAddressSchema, {
    addressId,
    couponCode,
    redeemPoints,
    buy,
  });
  const built = await buildCommerceContext(
    parsed.couponCode,
    parsed.addressId,
    parsed.redeemPoints,
    parsed.buy
  );
  return built ? quote(built) : null;
}

/**
 * Applying a coupon is the one endpoint here worth rate limiting: it is an
 * oracle that answers "is this a real code?" for any string, so unthrottled it
 * lets someone enumerate the coupon space at full speed.
 *
 * Keyed by user id where there is one: it can't be rotated the way an IP can.
 * A visitor is keyed by IP.
 */
export async function applyCoupon(code: string, buy?: string): Promise<CartQuote | null> {
  const couponCode = parseApplyCoupon(code);
  // Throttled in buildCommerceContext, with every other quote that has a code.
  return calculateCartTotal(couponCode, undefined, buy);
}

export async function removeCoupon(): Promise<CartQuote | null> {
  return calculateCartTotal();
}

export async function getEligibleCouponsForCart(buy?: string): Promise<{
  eligible: Array<{ code: string; description: string; discount: number }>;
  ineligible: Array<{ code: string; reason: string }>;
} | null> {
  const lines = buy === undefined ? undefined : parseOrThrow(cartLinesSchema, buy);
  const built = await buildCommerceContext(undefined, undefined, undefined, lines);
  if (!built) return null;
  const { context } = built;

  const result = await getEligibleCouponsFromEngine(context, context.cart.subtotal);

  return {
    eligible: result.eligible.map((c) => ({
      ...c,
      discount: c.discount / 100,
    })),
    ineligible: result.ineligible,
  };
}

/**
 * One variant's price after PRICE_RULEs, in the visitor's market (from the
 * location cookie or their default address), for the product page.
 */
export async function getProductPrice(
  variantId: string
): Promise<{ basePrice: number; effectivePrice: number; discount: number } | null> {
  const parsed = parseOrThrow(productPriceQuerySchema, { variantId });

  const resolved = await resolveCustomerLocation();
  const location = resolved
    ? await resolveLocationContext(resolved.pincode, resolved.lat, resolved.lng)
    : undefined;

  const variant = await prisma.productVariant.findUnique({
    where: { id: parsed.variantId },
    include: {
      product: {
        include: {
          categories: true,
          collectionProducts: true,
        },
      },
    },
  });

  if (!variant) return null;

  const marketPrice = (await marketPrices([variant.id], location?.marketId)).get(variant.id);

  const item: CartItemContext = {
    variantId: variant.id,
    productId: variant.productId,
    categoryIds: variant.product.categories.map((c) => c.categoryId),
    collectionIds: variant.product.collectionProducts.map((cp) => cp.collectionId),
    quantity: 1,
    basePrice: decimalToPaise(marketPrice?.price ?? variant.price),
    weight: variant.weight ? Number(variant.weight) : undefined,
    sku: variant.sku,
    productName: variant.product.name,
    variantName: variant.name,
  };

  const context: CommerceContext = {
    cart: { items: [item], subtotal: item.basePrice, totalQuantity: 1 },
    location,
    dateTime: new Date(),
  };

  const result = await calculatePrice(item, context);

  return {
    basePrice: result.basePrice / 100,
    effectivePrice: result.effectivePrice / 100,
    discount: result.discount / 100,
  };
}

/**
 * The product page's delivery check for the size the customer picked: its
 * stock, its price and so its delivery fee (checkDeliveryAvailabilityAction
 * in lib/actions/location.ts answers for the product as a whole). Public, so
 * throttled like that one, under the same key.
 */
export async function checkVariantDelivery(
  productId: string,
  variantId: string,
  pincode: string
): Promise<DeliveryAvailability> {
  if (!rateLimit(`checkDelivery:${await clientKey()}`, 30, 60_000)) {
    return { available: false, reason: "Too many requests — please try again shortly" };
  }
  const product = parseOrError(idSchema, productId);
  const variant = parseOrError(idSchema, variantId);
  const pin = parseOrError(pincodeSchema, pincode);
  if (!product.success) return { available: false, reason: product.error };
  if (!variant.success) return { available: false, reason: variant.error };
  if (!pin.success) return { available: false, reason: pin.error };
  return checkDeliveryAvailability(product.data, pin.data, variant.data);
}
