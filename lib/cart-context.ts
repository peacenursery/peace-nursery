import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { decimalToPaise } from "@/lib/commerce";
import type { CartItemContext, DeliveryGroupContext } from "@/lib/commerce";
import type { RouteLine, RoutePlan } from "@/lib/routing";
import { marketPrices } from "@/lib/market-prices";
import { soldOnline } from "@/lib/constants";

/** What every cart read includes, so the engine sees the same lines everywhere. */
export const CART_ITEMS_INCLUDE = {
  variant: {
    include: {
      product: {
        include: {
          categories: {
            select: {
              categoryId: true,
              // Commission falls back to the platform category's rate, then its parent's.
              category: { select: { commissionRate: true, ownerOutletId: true, parent: { select: { commissionRate: true } } } },
            },
          },
          collectionProducts: true,
        },
      },
    },
  },
} satisfies Prisma.CartItemInclude;

type CartRow = Prisma.CartItemGetPayload<{ include: typeof CART_ITEMS_INCLUDE }>;

/**
 * Engine lines for a cart, priced for the customer's market.
 *
 * The cart, the checkout quote and order creation all build their lines here,
 * so a Ranchi price shown in the cart is the Ranchi price charged.
 */
export async function toCartItemContexts(
  items: CartRow[],
  marketId: string | undefined
): Promise<CartItemContext[]> {
  const prices = await marketPrices(
    items.map((i) => i.variantId),
    marketId
  );

  return items.map((item) => ({
    variantId: item.variantId,
    productId: item.variant.productId,
    categoryIds: item.variant.product.categories.map((c) => c.categoryId),
    collectionIds: item.variant.product.collectionProducts.map((cp) => cp.collectionId),
    quantity: item.quantity,
    basePrice: decimalToPaise(prices.get(item.variantId)?.price ?? item.variant.price),
    weight: item.variant.weight ? Number(item.variant.weight) : undefined,
    sku: item.variant.sku,
    productName: item.variant.product.name,
    variantName: item.variant.name,
    kind: item.variant.product.kind,
    ownerOutletId: item.variant.product.ownerOutletId,
  }));
}

/** Router lines for a cart, priced as the engine priced them. */
export function cartRouteLines(items: CartRow[], contexts: CartItemContext[]): RouteLine[] {
  return items.map((item) => ({
    variantId: item.variantId,
    quantity: item.quantity,
    isBundle: item.variant.isBundle,
    unitPrice: contexts.find((c) => c.variantId === item.variantId)?.basePrice ?? 0,
    productName: item.variant.product.name,
    product: item.variant.product,
    sellable: item.variant.isActive && soldOnline(item.variant.product),
  }));
}

/** The engine's view of a route plan: one fee per delivery, keyed by outlet. */
export function deliveryGroupsFor(plan: RoutePlan): DeliveryGroupContext[] {
  return plan.groups.map((g) => ({
    key: g.outlet.id,
    // A courier delivery pays the courier fee, not the outlet's local one.
    outletId: g.mode === "LOCAL" ? g.outlet.id : undefined,
    variantIds: g.variantIds,
  }));
}
