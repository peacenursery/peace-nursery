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
} from "@/lib/commerce";
import type { CommerceContext, CartItemContext, CheckoutResult } from "@/lib/commerce";
import { resolveCustomerLocation, resolveServiceZone, getPincodeGeo } from "@/lib/location";

async function buildCommerceContext(
  couponCode?: string
): Promise<CommerceContext | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  const cart = await prisma.cart.findUnique({
    where: { userId: session.user.id },
    include: {
      items: {
        include: {
          variant: {
            include: {
              product: {
                include: {
                  categories: { include: { category: true } },
                  collectionProducts: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!cart || cart.items.length === 0) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: { _count: { select: { orders: true } } },
  });

  const resolved = await resolveCustomerLocation();
  const serviceZone = resolved
    ? await resolveServiceZone(resolved.pincode, resolved.lat, resolved.lng)
    : null;
  // location.state is still a live condition field (evaluator.ts's
  // "location.state") — PincodeGeo is the only source for it here, since
  // ServiceZone does not carry a state.
  const geo = resolved ? await getPincodeGeo(resolved.pincode) : null;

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
          segments: [],
        }
      : undefined,
    cart: {
      items: cartItems,
      subtotal,
      totalQuantity: cartItems.reduce((sum, i) => sum + i.quantity, 0),
      commerceMode: cart.commerceMode,
    },
    location: resolved
      ? {
          city: serviceZone?.city,
          state: geo?.state ?? undefined,
          region: serviceZone?.region ?? undefined,
          pincode: resolved.pincode,
          serviceZoneId: serviceZone?.id,
          fulfilmentLocationId: serviceZone?.fulfilmentLocationId ?? undefined,
          latitude: resolved.lat,
          longitude: resolved.lng,
        }
      : undefined,
    commerceMode: cart.commerceMode,
    dateTime: new Date(),
    couponCode,
  };
}

export async function calculateCartTotal(
  couponCode?: string
): Promise<CheckoutResult | null> {
  const context = await buildCommerceContext(couponCode);
  if (!context) return null;

  const result = await calculateCheckout(context);
  return checkoutResultToRupees(result);
}

export async function applyCoupon(code: string): Promise<CheckoutResult | null> {
  return calculateCartTotal(code);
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
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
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
    cart: { items: [item], subtotal: item.basePrice, totalQuantity: 1, commerceMode },
    commerceMode,
    dateTime: new Date(),
  };

  const result = await calculatePrice(item, context);

  return {
    basePrice: result.basePrice / 100,
    effectivePrice: result.effectivePrice / 100,
    discount: result.discount / 100,
  };
}
