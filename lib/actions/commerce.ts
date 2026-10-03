"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  calculateCheckout,
  checkoutResultToRupees,
  calculatePrice,
  getEligibleCoupons as getEligibleCouponsFromEngine,
  toPaise,
  decimalToPaise,
  resolveLocationContext,
} from "@/lib/commerce";
import type { CommerceContext, CartItemContext, CheckoutResult } from "@/lib/commerce";
import { resolveCustomerLocation } from "@/lib/location";
import { evaluateUserSegments } from "@/lib/segments";
import { rateLimit, userKey } from "@/lib/rate-limit";
import {
  parseApplyCoupon,
  cartTotalForAddressSchema,
  cartTotalQuerySchema,
  productPriceQuerySchema,
} from "@/lib/validation/checkout";
import { parseOrThrow } from "@/lib/validation";

/**
 * Generous enough that a customer trying a few codes from an email never
 * notices, tight enough that enumeration is pointless.
 */
const COUPON_ATTEMPT_LIMIT = 15;
const COUPON_ATTEMPT_WINDOW_MS = 60_000;

async function buildCommerceContext(
  couponCode?: string,
  addressId?: string,
  redeemPoints?: number
): Promise<CommerceContext | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  const userId = session.user.id;

  // When an addressId is given (checkout, once a shipping address is
  // selected) resolve location from THAT ADDRESS — mirroring createOrder
  // (lib/actions/orders.ts) so the quote shown here is the quote that will
  // actually be charged. Otherwise (cart page, or checkout before any
  // address is selected) fall back to the browsing cookie — there is no
  // destination yet, so the cookie's approximation is the best we have.
  const resolveLocation = async () => {
    if (addressId) {
      // Scope by userId, not just id — see the IDOR note in createOrder.
      const address = await prisma.address.findFirst({
        where: { id: addressId, userId },
      });
      return address
        ? resolveLocationContext(
            address.pincode,
            address.latitude ?? undefined,
            address.longitude ?? undefined
          )
        : undefined;
    }
    const resolved = await resolveCustomerLocation();
    return resolved
      ? resolveLocationContext(resolved.pincode, resolved.lat, resolved.lng)
      : undefined;
  };

  // The cart, the customer, their segments and the delivery location are four
  // independent reads. They were awaited one after another — roughly a dozen
  // queries in a single chain — which is what made /cart and /checkout slow.
  // Run together, the wall time is the slowest of them, not the sum.
  const [cart, user, segments, location] = await Promise.all([
    prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: {
                  include: {
                    categories: { select: { categoryId: true } },
                    collectionProducts: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { orders: true } } },
    }),
    // Segment membership drives `user.segments` conditions in the rule engine.
    // This was hardcoded to [], so every segment-targeted rule matched nothing.
    evaluateUserSegments(userId),
    resolveLocation(),
  ]);

  if (!cart || cart.items.length === 0) return null;

  const cartItems: CartItemContext[] = cart.items.map((item) => ({
    variantId: item.variantId,
    productId: item.variant.productId,
    categoryIds: item.variant.product.categories.map((c) => c.categoryId),
    collectionIds: item.variant.product.collectionProducts.map((cp) => cp.collectionId),
    quantity: item.quantity,
    basePrice: decimalToPaise(item.variant.price),
    quickPrice: item.variant.quickPrice
      ? decimalToPaise(item.variant.quickPrice)
      : undefined,
    weight: item.variant.weight ? Number(item.variant.weight) : undefined,
    sku: item.variant.sku,
    productName: item.variant.product.name,
    variantName: item.variant.name,
  }));

  const subtotal = cartItems.reduce(
    (sum, item) => sum + item.basePrice * item.quantity,
    0
  );

  return {
    user: user
      ? {
          id: user.id,
          isNew: user._count.orders === 0,
          orderCount: user._count.orders,
          isFirstOrder: user._count.orders === 0,
          segments,
        }
      : undefined,
    cart: {
      items: cartItems,
      subtotal,
      totalQuantity: cartItems.reduce((sum, i) => sum + i.quantity, 0),
      commerceMode: cart.commerceMode,
    },
    location,
    commerceMode: cart.commerceMode,
    dateTime: new Date(),
    couponCode,
    redeemPoints,
  };
}

export async function calculateCartTotal(
  couponCode?: string,
  redeemPoints?: number
): Promise<CheckoutResult | null> {
  const parsed = parseOrThrow(cartTotalQuerySchema, { couponCode, redeemPoints });
  const context = await buildCommerceContext(
    parsed.couponCode,
    undefined,
    parsed.redeemPoints
  );
  if (!context) return null;

  const result = await calculateCheckout(context);
  return checkoutResultToRupees(result);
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
  redeemPoints?: number
): Promise<CheckoutResult | null> {
  const parsed = parseOrThrow(cartTotalForAddressSchema, {
    addressId,
    couponCode,
    redeemPoints,
  });
  const context = await buildCommerceContext(
    parsed.couponCode,
    parsed.addressId,
    parsed.redeemPoints
  );
  if (!context) return null;

  const result = await calculateCheckout(context);
  return checkoutResultToRupees(result);
}

/**
 * Applying a coupon is the one endpoint here worth rate limiting: it is an
 * oracle that answers "is this a real code?" for any string, so unthrottled it
 * lets someone enumerate the coupon space at full speed.
 *
 * Keyed by user id rather than IP. This path requires a session, and a user id
 * cannot be rotated the way an IP can — an attacker would need a fresh account
 * per bucket, which is a far higher bar than a fresh IP.
 */
export async function applyCoupon(code: string): Promise<CheckoutResult | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const couponCode = parseApplyCoupon(code);

  if (
    !rateLimit(
      `applyCoupon:${userKey(session.user.id)}`,
      COUPON_ATTEMPT_LIMIT,
      COUPON_ATTEMPT_WINDOW_MS
    )
  ) {
    throw new Error("Too many coupon attempts — please try again in a minute");
  }

  return calculateCartTotal(couponCode);
}

export async function removeCoupon(): Promise<CheckoutResult | null> {
  return calculateCartTotal();
}

export async function getEligibleCouponsForCart(): Promise<{
  eligible: Array<{ code: string; description: string; discount: number }>;
  ineligible: Array<{ code: string; reason: string }>;
} | null> {
  const context = await buildCommerceContext();
  if (!context) return null;

  const result = await getEligibleCouponsFromEngine(context, context.cart.subtotal);

  return {
    eligible: result.eligible.map((c) => ({
      ...c,
      discount: c.discount / 100,
    })),
    ineligible: result.ineligible,
  };
}

export async function getProductPrice(
  variantId: string,
  commerceMode: string = "STANDARD"
): Promise<{ basePrice: number; effectivePrice: number; discount: number } | null> {
  const parsed = parseOrThrow(productPriceQuerySchema, {
    variantId,
    commerceMode: commerceMode === "STANDARD" || commerceMode === "QUICK"
      ? commerceMode
      : undefined,
  });
  const mode = parsed.commerceMode ?? "STANDARD";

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

  const item: CartItemContext = {
    variantId: variant.id,
    productId: variant.productId,
    categoryIds: variant.product.categories.map((c) => c.categoryId),
    collectionIds: variant.product.collectionProducts.map((cp) => cp.collectionId),
    quantity: 1,
    basePrice: decimalToPaise(variant.price),
    quickPrice: variant.quickPrice ? decimalToPaise(variant.quickPrice) : undefined,
    weight: variant.weight ? Number(variant.weight) : undefined,
    sku: variant.sku,
    productName: variant.product.name,
    variantName: variant.name,
  };

  const context: CommerceContext = {
    cart: { items: [item], subtotal: item.basePrice, totalQuantity: 1, commerceMode: mode },
    commerceMode: mode,
    dateTime: new Date(),
  };

  const result = await calculatePrice(item, context);

  return {
    basePrice: result.basePrice / 100,
    effectivePrice: result.effectivePrice / 100,
    discount: result.discount / 100,
  };
}
